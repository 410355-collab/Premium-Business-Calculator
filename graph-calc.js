/* ==========================================================================
   graph-calc.js — High-DPI HTML5 Canvas Function Graphing Engine
   Safe recursive-descent math parser (implicit mult, asymptote breakpoints),
   multi-curve overlay, wheel/pinch zoom, drag pan, and tap-to-trace (x, y).
   ========================================================================== */
(function () {
    'use strict';

    const STORAGE_KEY = 'bCalc_graph_functions';
    const PALETTE = ['#4a90d9', '#4caf7d', '#e07a5f', '#9b72aa', '#d9a441'];
    const FUNCTIONS_SET = new Set([
        'sin', 'cos', 'tan', 'asin', 'acos', 'atan',
        'sqrt', 'abs', 'ln', 'log', 'exp', 'floor', 'ceil'
    ]);
    const CONSTANTS_SET = new Set(['pi', 'e']);

    let functions = loadFunctions();
    let activeFnId = functions[0]?.id || 1;
    let focusedInput = null;
    const params = {}; // Parameter sliders { a: 1, b: 1, ... }

    // Viewport state (world coordinates at canvas center + pixels per unit)
    let view = {
        cx: 0,
        cy: 0,
        sx: 34, // pixels per unit (X axis)
        sy: 34  // pixels per unit (Y axis) — independent so non-uniform zoom is possible
    };
    const MIN_SCALE = 0.5;
    const MAX_SCALE = 20000;

    // Extra analysis / display options (persisted)
    const SETTINGS_KEY = 'bCalc_graph_settings';
    const settings = loadSettings();
    const analysisCache = new Map();
    let panelEl = null;
    let panelTab = 'window';
    let panelSig = '';
    let angleDeg = false; // mirrors global trig mode (bCalc_trig_mode), refreshed each draw

    function loadSettings() {
        const def = { keyPoints: true, tangent: false, integral: false, intA: 0, intB: 1, tableStart: 0, tableStep: 1 };
        try {
            const raw = JSON.parse(localStorage.getItem('bCalc_graph_settings') || 'null');
            if (raw && typeof raw === 'object') return Object.assign(def, raw);
        } catch (e) {}
        return def;
    }
    function saveSettings() {
        try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) {}
    }
    function readAngleDeg() {
        // Same key & default as script.js (KEY_TRIG_MODE) so the RAD/DEG tag drives the graph too
        return (localStorage.getItem('bCalc_trig_mode') || 'deg') === 'deg';
    }
    function t(key, fallback) {
        const lang = localStorage.getItem('bCalc_lang') || 'en';
        const dict = window.I18N && (window.I18N[lang] || window.I18N.en);
        return (dict && dict[key]) || fallback;
    }

    // Trace state
    let tracePoint = null; // { fnId, color, x, y, px, py }

    // Canvas & DOM refs
    let canvas = null;
    let ctx = null;
    let resizeObserver = null;
    let rafId = null;

    function loadFunctions() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed) && parsed.length > 0) {
                    const legacyColorMap = {
                        '#29b6f6': PALETTE[0],
                        '#00e676': PALETTE[1],
                        '#ff7043': PALETTE[2],
                        '#ab47bc': PALETTE[3],
                        '#ffd54f': PALETTE[4]
                    };
                    return parsed.slice(0, 5).map((fn) => {
                        const mapped = fn && fn.color ? legacyColorMap[fn.color.toLowerCase()] : null;
                        return mapped ? { ...fn, color: mapped } : fn;
                    });
                }
            }
        } catch (e) {}
        return [
            { id: 1, expr: 'sin(x)', color: PALETTE[0], visible: true },
            { id: 2, expr: '0.2x^2 - 1', color: PALETTE[1], visible: true }
        ];
    }

    function saveFunctions() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(functions));
        } catch (e) {}
    }

    /* ======================================================================
       Safe Tokenizer & Recursive-Descent Expression Compiler
       ====================================================================== */
    function normalizeExpr(raw) {
        return String(raw || '')
            .trim()
            .replace(/×/g, '*')
            .replace(/÷/g, '/')
            .replace(/−/g, '-')
            .replace(/π/g, 'pi')
            .replace(/√\s*\(/g, 'sqrt(')
            .replace(/√\s*([a-zA-Z0-9_.]+)/g, 'sqrt($1)');
    }

    function tokenize(expr) {
        const tokens = [];
        let i = 0;
        const len = expr.length;

        while (i < len) {
            const ch = expr[i];
            if (/\s/.test(ch)) {
                i++;
                continue;
            }
            // Number (including decimals & scientific notation like 1e-3)
            if (/[0-9.]/.test(ch)) {
                let numStr = '';
                let hasDot = false;
                while (i < len && (/[0-9]/.test(expr[i]) || (expr[i] === '.' && !hasDot))) {
                    if (expr[i] === '.') hasDot = true;
                    numStr += expr[i++];
                }
                if (i < len && (expr[i] === 'e' || expr[i] === 'E')) {
                    const next = expr[i + 1];
                    const next2 = expr[i + 2];
                    if (/[0-9]/.test(next) || ((next === '+' || next === '-') && /[0-9]/.test(next2))) {
                        numStr += expr[i++];
                        if (expr[i] === '+' || expr[i] === '-') numStr += expr[i++];
                        while (i < len && /[0-9]/.test(expr[i])) numStr += expr[i++];
                    }
                }
                const val = parseFloat(numStr);
                if (Number.isNaN(val)) throw new Error('Invalid number');
                tokens.push({ type: 'num', value: val });
                continue;
            }
            // Identifier (function, constant, or variable x)
            if (/[a-zA-Z_]/.test(ch)) {
                let ident = '';
                while (i < len && /[a-zA-Z0-9_]/.test(expr[i])) {
                    ident += expr[i++];
                }
                const lower = ident.toLowerCase();
                if (FUNCTIONS_SET.has(lower) || /^log_[0-9]+$/.test(lower)) {
                    tokens.push({ type: 'fn', value: lower });
                } else if (CONSTANTS_SET.has(lower)) {
                    tokens.push({ type: 'const', value: lower });
                } else if (lower === 'x' || lower === 'y') {
                    tokens.push({ type: 'var', value: lower });
                } else if (lower.length === 1 && /[a-z]/.test(lower)) {
                    tokens.push({ type: 'param', value: lower });
                } else {
                    // Support glued identifiers like "xsin" or "ex" by splitting char by char if needed
                    let splitOk = true;
                    const subTokens = [];
                    for (let k = 0; k < lower.length; k++) {
                        const c = lower[k];
                        if (c === 'x' || c === 'y') subTokens.push({ type: 'var', value: c });
                        else if (c === 'e') subTokens.push({ type: 'const', value: 'e' });
                        else if (/[a-z]/.test(c)) subTokens.push({ type: 'param', value: c });
                        else { splitOk = false; break; }
                    }
                    if (splitOk && subTokens.length > 0) {
                        tokens.push(...subTokens);
                    } else {
                        throw new Error('Unknown identifier: ' + ident);
                    }
                }
                continue;
            }
            if ('+-*/^'.includes(ch)) {
                tokens.push({ type: 'op', value: ch });
                i++;
                continue;
            }
            if (ch === '(' || ch === ')') {
                tokens.push({ type: 'paren', value: ch });
                i++;
                continue;
            }
            if (ch === ',') {
                tokens.push({ type: 'comma', value: ',' });
                i++;
                continue;
            }
            throw new Error('Unexpected character: ' + ch);
        }

        // Insert implicit multiplication '*'
        const out = [];
        for (let idx = 0; idx < tokens.length; idx++) {
            const curr = tokens[idx];
            if (idx > 0) {
                const prev = tokens[idx - 1];
                const prevIsValue =
                    prev.type === 'num' ||
                    prev.type === 'var' ||
                    prev.type === 'const' ||
                    (prev.type === 'paren' && prev.value === ')');
                const currStartsValue =
                    curr.type === 'num' ||
                    curr.type === 'var' ||
                    curr.type === 'const' ||
                    curr.type === 'fn' ||
                    (curr.type === 'paren' && curr.value === '(');

                if (prevIsValue && currStartsValue) {
                    out.push({ type: 'op', value: '*' });
                }
            }
            out.push(curr);
        }
        return out;
    }

    // θ / theta / t → internal variable x (curve parameter)
    function toParamVar(str) {
        return String(str)
            .replace(/θ|theta/gi, 'x')
            .replace(/(?<![a-zA-Z_])t(?![a-zA-Z_0-9])/gi, 'x');
    }

    function compileExpression(raw) {
        const trimmedRaw = String(raw || '').trim();
        if (!trimmedRaw) return null;

        // 1. 不等式支援: >=, <=, >, <, ≥, ≤
        const ineqMatch = trimmedRaw.match(/^(.+?)\s*(>=|<=|≥|≤|>|<)\s*(.+)$/);
        if (ineqMatch) {
            const lhsFn = compileExpression(ineqMatch[1]);
            const rhsFn = compileExpression(ineqMatch[3]);
            if (!lhsFn || !rhsFn) return null;
            const op = ineqMatch[2].replace('≥', '>=').replace('≤', '<=');
            const strict = op === '>' || op === '<';
            const ineqFn = (x, y) => {
                const d = lhsFn(x, y) - rhsFn(x, y);
                if (op === '>' || op === '>=') return d;
                return -d;
            };
            ineqFn.isInequality = true;
            ineqFn.strict = strict;
            ineqFn.usedParams = new Set([...(lhsFn.usedParams || []), ...(rhsFn.usedParams || [])]);
            return ineqFn;
        }

        // 1.5 參數式曲線: (fx(t), fy(t))
        if (trimmedRaw[0] === '(' && trimmedRaw.endsWith(')')) {
            const inner = trimmedRaw.slice(1, -1);
            let depth = 0, ok = true;
            const commas = [];
            for (let i = 0; i < inner.length; i++) {
                const c = inner[i];
                if (c === '(') depth++;
                else if (c === ')') { depth--; if (depth < 0) { ok = false; break; } }
                else if (c === ',' && depth === 0) commas.push(i);
            }
            if (ok && depth === 0 && commas.length === 1) {
                const fx = compileExpression(toParamVar(inner.slice(0, commas[0])));
                const fy = compileExpression(toParamVar(inner.slice(commas[0] + 1)));
                if (!fx || !fy) return null;
                const pf = () => NaN;
                pf.isParametric = true;
                pf.fx = fx;
                pf.fy = fy;
                pf.usedParams = new Set([...(fx.usedParams || []), ...(fy.usedParams || [])]);
                return pf;
            }
        }

        // 2. 方程式支援: y = f(x), x = c, 或隱函數 F(x, y) = G(x, y)
        const eqIdx = trimmedRaw.indexOf('=');
        if (eqIdx !== -1) {
            const lhsRaw = trimmedRaw.slice(0, eqIdx).trim();
            const rhsRaw = trimmedRaw.slice(eqIdx + 1).trim();
            if (!lhsRaw || !rhsRaw) return null;
            // 極座標: r = f(θ)
            if (/^r$/i.test(lhsRaw) && !/\by\b/i.test(rhsRaw)) {
                const fr = compileExpression(toParamVar(rhsRaw));
                if (!fr) return null;
                const polar = () => NaN;
                polar.isPolar = true;
                polar.fr = fr;
                polar.usedParams = fr.usedParams || new Set();
                return polar;
            }
            if (/^y$/i.test(lhsRaw) && !/\by\b/i.test(rhsRaw)) {
                return compileExpression(rhsRaw);
            }
            if (/^x$/i.test(lhsRaw) && !/\b[xy]\b/i.test(rhsRaw)) {
                const rhsFn = compileExpression(rhsRaw);
                if (!rhsFn) return null;
                const xVal = rhsFn(0, 0);
                if (!Number.isFinite(xVal)) throw new Error('Invalid vertical line');
                const vFn = () => NaN;
                vFn.isVertical = true;
                vFn.xValue = xVal;
                vFn.usedParams = rhsFn.usedParams || new Set();
                return vFn;
            }
            const lhsFn = compileExpression(lhsRaw);
            const rhsFn = compileExpression(rhsRaw);
            if (!lhsFn || !rhsFn) return null;
            const impFn = (x, y) => lhsFn(x, y) - rhsFn(x, y);
            impFn.isImplicit = true;
            impFn.usedParams = new Set([...(lhsFn.usedParams || []), ...(rhsFn.usedParams || [])]);
            return impFn;
        }

        const norm = normalizeExpr(trimmedRaw);
        if (!norm) return null;
        const tokens = tokenize(norm);
        if (tokens.length === 0) return null;

        const usedParams = new Set();
        let pos = 0;
        const peek = () => tokens[pos];
        const consume = () => tokens[pos++];

        function parseExpr() {
            let left = parseTerm();
            while (peek() && peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
                const op = consume().value;
                const right = parseTerm();
                const l = left, r = right;
                left = op === '+' ? (x, y) => l(x, y) + r(x, y) : (x, y) => l(x, y) - r(x, y);
            }
            return left;
        }

        function parseTerm() {
            let left = parseUnary();
            while (peek() && peek().type === 'op' && (peek().value === '*' || peek().value === '/')) {
                const op = consume().value;
                const right = parseUnary();
                const l = left, r = right;
                left = op === '*' ? (x, y) => l(x, y) * r(x, y) : (x, y) => l(x, y) / r(x, y);
            }
            return left;
        }

        function parseUnary() {
            if (peek() && peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
                const op = consume().value;
                const operand = parseUnary();
                return op === '-' ? (x) => -operand(x) : operand;
            }
            return parsePower();
        }

        function parsePower() {
            let base = parsePrimary();
            if (peek() && peek().type === 'op' && peek().value === '^') {
                consume();
                const exp = parseUnary(); // right-associative
                const b = base, e = exp;
                return (x, y) => Math.pow(b(x, y), e(x, y));
            }
            return base;
        }

        function parsePrimary() {
            const tok = peek();
            if (!tok) throw new Error('Unexpected end of expression');

            if (tok.type === 'num') {
                consume();
                const v = tok.value;
                return () => v;
            }
            if (tok.type === 'var') {
                consume();
                return tok.value === 'y' ? (x, y) => y : (x) => x;
            }
            if (tok.type === 'param') {
                consume();
                const pName = tok.value;
                usedParams.add(pName);
                if (params[pName] === undefined) params[pName] = 1;
                return () => params[pName];
            }
            if (tok.type === 'const') {
                consume();
                const v = tok.value === 'pi' ? Math.PI : Math.E;
                return () => v;
            }
            if (tok.type === 'fn') {
                const fnName = consume().value;
                let argFn;
                if (peek() && peek().type === 'paren' && peek().value === '(') {
                    consume();
                    argFn = parseExpr();
                    if (fnName === 'log' && peek() && peek().type === 'comma') {
                        consume();
                        const valFn = parseExpr();
                        if (!peek() || peek().type !== 'paren' || peek().value !== ')') {
                            throw new Error('Missing closing parenthesis');
                        }
                        consume();
                        return (x) => Math.log(valFn(x)) / Math.log(argFn(x));
                    }
                    if (!peek() || peek().type !== 'paren' || peek().value !== ')') {
                        throw new Error('Missing closing parenthesis');
                    }
                    consume();
                } else {
                    argFn = parseUnary();
                }
                return makeMathFn(fnName, argFn);
            }
            if (tok.type === 'paren' && tok.value === '(') {
                consume();
                const inner = parseExpr();
                if (!peek() || peek().type !== 'paren' || peek().value !== ')') {
                    throw new Error('Missing closing parenthesis');
                }
                consume();
                return inner;
            }
            throw new Error('Unexpected token');
        }

        const fn = parseExpr();
        if (pos < tokens.length) {
            throw new Error('Unexpected trailing tokens');
        }
        fn.usedParams = usedParams;
        return fn;
    }

    function makeMathFn(name, argFn) {
        if (name.startsWith('log_')) {
            const base = parseFloat(name.slice(4));
            if (!Number.isNaN(base) && base > 0 && base !== 1) {
                const lnBase = Math.log(base);
                return (x) => Math.log(argFn(x)) / lnBase;
            }
            throw new Error('Invalid log base');
        }
        const isDeg = () => angleDeg;
        switch (name) {
            case 'sin': return (x) => Math.sin(isDeg() ? argFn(x) * Math.PI / 180 : argFn(x));
            case 'cos': return (x) => Math.cos(isDeg() ? argFn(x) * Math.PI / 180 : argFn(x));
            case 'tan': return (x) => Math.tan(isDeg() ? argFn(x) * Math.PI / 180 : argFn(x));
            case 'asin': return (x) => { const v = Math.asin(argFn(x)); return isDeg() ? v * 180 / Math.PI : v; };
            case 'acos': return (x) => { const v = Math.acos(argFn(x)); return isDeg() ? v * 180 / Math.PI : v; };
            case 'atan': return (x) => { const v = Math.atan(argFn(x)); return isDeg() ? v * 180 / Math.PI : v; };
            case 'sqrt': return (x) => Math.sqrt(argFn(x));
            case 'abs': return (x) => Math.abs(argFn(x));
            case 'ln': return (x) => Math.log(argFn(x));
            case 'log': return (x) => Math.log10(argFn(x));
            case 'exp': return (x) => Math.exp(argFn(x));
            case 'floor': return (x) => Math.floor(argFn(x));
            case 'ceil': return (x) => Math.ceil(argFn(x));
            default: throw new Error('Unknown function: ' + name);
        }
    }

    /* ======================================================================
       Coordinate Transforms & Grid Helpers
       ====================================================================== */
    function worldToScreenX(wx, width) {
        return width / 2 + (wx - view.cx) * view.sx;
    }
    function worldToScreenY(wy, height) {
        return height / 2 - (wy - view.cy) * view.sy;
    }
    function screenToWorldX(px, width) {
        return view.cx + (px - width / 2) / view.sx;
    }
    function screenToWorldY(py, height) {
        return view.cy - (py - height / 2) / view.sy;
    }
    function getCanvasSize() {
        const dpr = Math.min(window.devicePixelRatio || 1, 3);
        return { w: canvas ? canvas.width / dpr : 0, h: canvas ? canvas.height / dpr : 0 };
    }

    function getNiceStep(pixelsPerUnit) {
        const targetPx = 60;
        const rawStep = targetPx / pixelsPerUnit;
        const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
        const norm = rawStep / mag;
        if (norm < 1.5) return 1 * mag;
        if (norm < 3.5) return 2 * mag;
        if (norm < 7.5) return 5 * mag;
        return 10 * mag;
    }

    function formatTick(val) {
        if (Math.abs(val) < 1e-10) return '0';
        if (Math.abs(val) >= 10000 || (Math.abs(val) < 0.001 && val !== 0)) {
            return val.toExponential(1);
        }
        return parseFloat(val.toPrecision(6)).toString();
    }

    /* ======================================================================
       Canvas Rendering
       ====================================================================== */
    function scheduleDraw() {
        if (rafId) return;
        rafId = requestAnimationFrame(() => {
            rafId = null;
            draw();
        });
    }

    function resizeCanvas() {
        if (!canvas) return;
        const wrap = canvas.parentElement;
        if (!wrap) return;
        const rect = wrap.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 3);
        const w = Math.floor(rect.width * dpr);
        const h = Math.floor(rect.height * dpr);
        if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
        }
        scheduleDraw();
    }

    function draw() {
        if (!canvas || !ctx) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 3);
        const width = canvas.width / dpr;
        const height = canvas.height / dpr;
        if (width <= 0 || height <= 0) return;

        ctx.save();
        ctx.scale(dpr, dpr);
        ctx.clearRect(0, 0, width, height);

        const isLight = document.body.classList.contains('light-mode');
        const minorGridColor = isLight ? 'rgba(15, 23, 42, 0.06)' : 'rgba(255, 255, 255, 0.05)';
        const majorGridColor = isLight ? 'rgba(15, 23, 42, 0.13)' : 'rgba(255, 255, 255, 0.11)';
        const axisColor = isLight ? 'rgba(15, 23, 42, 0.48)' : 'rgba(255, 255, 255, 0.42)';
        const labelColor = isLight ? 'rgba(15, 23, 42, 0.65)' : 'rgba(255, 255, 255, 0.55)';

        angleDeg = readAngleDeg();
        const stepX = getNiceStep(view.sx);
        const stepY = getNiceStep(view.sy);
        const minorX = stepX / 2;
        const minorY = stepY / 2;

        const xMin = screenToWorldX(0, width);
        const xMax = screenToWorldX(width, width);
        const yMin = screenToWorldY(height, height);
        const yMax = screenToWorldY(0, height);

        // Minor Grid
        ctx.strokeStyle = minorGridColor;
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let wx = Math.floor(xMin / minorX) * minorX; wx <= xMax; wx += minorX) {
            const px = Math.round(worldToScreenX(wx, width)) + 0.5;
            ctx.moveTo(px, 0);
            ctx.lineTo(px, height);
        }
        for (let wy = Math.floor(yMin / minorY) * minorY; wy <= yMax; wy += minorY) {
            const py = Math.round(worldToScreenY(wy, height)) + 0.5;
            ctx.moveTo(0, py);
            ctx.lineTo(width, py);
        }
        ctx.stroke();

        // Major Grid
        ctx.strokeStyle = majorGridColor;
        ctx.lineWidth = 1;
        ctx.beginPath();
        const startMajorX = Math.floor(xMin / stepX) * stepX;
        for (let wx = startMajorX; wx <= xMax; wx += stepX) {
            const px = Math.round(worldToScreenX(wx, width)) + 0.5;
            ctx.moveTo(px, 0);
            ctx.lineTo(px, height);
        }
        const startMajorY = Math.floor(yMin / stepY) * stepY;
        for (let wy = startMajorY; wy <= yMax; wy += stepY) {
            const py = Math.round(worldToScreenY(wy, height)) + 0.5;
            ctx.moveTo(0, py);
            ctx.lineTo(width, py);
        }
        ctx.stroke();

        // Axes
        const originX = worldToScreenX(0, width);
        const originY = worldToScreenY(0, height);
        ctx.strokeStyle = axisColor;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        if (originX >= 0 && originX <= width) {
            ctx.moveTo(originX, 0);
            ctx.lineTo(originX, height);
        }
        if (originY >= 0 && originY <= height) {
            ctx.moveTo(0, originY);
            ctx.lineTo(width, originY);
        }
        ctx.stroke();

        // Tick Labels
        ctx.fillStyle = labelColor;
        ctx.font = '10px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        const labelY = Math.min(Math.max(originY + 4, 4), height - 16);
        for (let wx = startMajorX; wx <= xMax; wx += stepX) {
            if (Math.abs(wx) < stepX * 0.1) continue;
            const px = worldToScreenX(wx, width);
            if (px > 18 && px < width - 18) {
                ctx.fillText(formatTick(wx), px, labelY);
            }
        }
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        const labelX = Math.min(Math.max(originX - 5, 28), width - 6);
        for (let wy = startMajorY; wy <= yMax; wy += stepY) {
            if (Math.abs(wy) < stepY * 0.1) continue;
            const py = worldToScreenY(wy, height);
            if (py > 12 && py < height - 12) {
                ctx.fillText(formatTick(wy), labelX, py);
            }
        }

        // Definite integral shading (active plain function)
        drawIntegralShade(width, height);

        // Plot Functions
        const sampleStepPx = 1.5;
        functions.forEach((fnItem) => {
            if (!fnItem.visible || !fnItem.compiled) return;
            const evaluator = fnItem.compiled;

            ctx.strokeStyle = fnItem.color;
            ctx.lineWidth = 2.25;
            ctx.lineJoin = 'round';
            ctx.lineCap = 'round';
            ctx.beginPath();

            if (evaluator.isPolar || evaluator.isParametric) {
                drawSpecialCurve(evaluator, width, height);
                return;
            }

            if (evaluator.isVertical) {
                const px = worldToScreenX(evaluator.xValue, width);
                if (px >= -2 && px <= width + 2) {
                    ctx.moveTo(px, 0);
                    ctx.lineTo(px, height);
                    ctx.stroke();
                }
                return;
            }

            // 隱函數 F(x, y) = G(x, y) 與不等式區域繪製
            if (evaluator.isImplicit || evaluator.isInequality) {
                const cell = 6;
                if (evaluator.isInequality) {
                    ctx.save();
                    ctx.fillStyle = fnItem.color;
                    ctx.globalAlpha = 0.16;
                    for (let py = 0; py < height; py += cell) {
                        const wy = screenToWorldY(py + cell / 2, height);
                        for (let px = 0; px < width; px += cell) {
                            const wx = screenToWorldX(px + cell / 2, width);
                            let val;
                            try { val = evaluator(wx, wy); } catch (e) { val = NaN; }
                            if (Number.isFinite(val) && (evaluator.strict ? val > 0 : val >= 0)) {
                                ctx.fillRect(px, py, cell, cell);
                            }
                        }
                    }
                    ctx.restore();
                }

                // 繪製等值線 / 邊界線 (d = 0)
                // 嚴格不等式 (>, <) 採網格相位虛線（避免 Canvas setLineDash 於每段 moveTo 重置成實線）；>= / <= 採實線
                ctx.save();
                ctx.setLineDash([]);
                ctx.beginPath();
                for (let py = 0; py < height; py += cell) {
                    const y1 = screenToWorldY(py, height);
                    const y2 = screenToWorldY(py + cell, height);
                    for (let px = 0; px < width; px += cell) {
                        const x1 = screenToWorldX(px, width);
                        const x2 = screenToWorldX(px + cell, width);
                        let v00, v10, v01, v11;
                        try {
                            v00 = evaluator(x1, y1);
                            v10 = evaluator(x2, y1);
                            v01 = evaluator(x1, y2);
                            v11 = evaluator(x2, y2);
                        } catch (e) { continue; }
                        if (![v00, v10, v01, v11].every(Number.isFinite)) continue;
                        const pts = [];
                        if ((v00 > 0) !== (v10 > 0)) pts.push([px + cell * (v00 / (v00 - v10)), py]);
                        if ((v10 > 0) !== (v11 > 0)) pts.push([px + cell, py + cell * (v10 / (v10 - v11))]);
                        if ((v01 > 0) !== (v11 > 0)) pts.push([px + cell * (v01 / (v01 - v11)), py + cell]);
                        if ((v00 > 0) !== (v01 > 0)) pts.push([px, py + cell * (v00 / (v00 - v01))]);
                        if (pts.length >= 2) {
                            const isDashedSkip = evaluator.isInequality && evaluator.strict && ((Math.floor(px / cell) + Math.floor(py / cell)) % 3 === 2);
                            if (!isDashedSkip) {
                                ctx.moveTo(pts[0][0], pts[0][1]);
                                ctx.lineTo(pts[1][0], pts[1][1]);
                            }
                        }
                    }
                }
                ctx.stroke();
                ctx.restore();
                return;
            }

            let penDown = false;
            let prevPy = null;
            let prevWy = null;

            for (let px = 0; px <= width; px += sampleStepPx) {
                const wx = screenToWorldX(px, width);
                let wy;
                try {
                    wy = evaluator(wx);
                } catch (e) {
                    wy = NaN;
                }

                if (typeof wy !== 'number' || !Number.isFinite(wy)) {
                    penDown = false;
                    prevPy = null;
                    prevWy = null;
                    continue;
                }

                const py = worldToScreenY(wy, height);

                // Asymptote / discontinuity detection
                if (penDown && prevPy !== null && prevWy !== null) {
                    const dyPx = Math.abs(py - prevPy);
                    if (dyPx > height * 0.78 && prevWy * wy < 0) {
                        penDown = false;
                    } else if (dyPx > height * 2.5) {
                        penDown = false;
                    }
                }

                // Clamp extreme off-screen values so canvas doesn't glitch
                const clampedPy = Math.max(-height * 2, Math.min(height * 3, py));

                if (!penDown) {
                    ctx.moveTo(px, clampedPy);
                    penDown = true;
                } else {
                    ctx.lineTo(px, clampedPy);
                }
                prevPy = py;
                prevWy = wy;
            }
            ctx.stroke();
        });

        // Key points (roots / y-intercept / extrema) of the active function
        if (settings.keyPoints) {
            const act = functions.find((f) => f.id === activeFnId);
            if (act && act.visible && act.compiled) {
                analyzeFunction(act, xMin, xMax, yMax - yMin).forEach((kp) => {
                    const px = worldToScreenX(kp.x, width);
                    const py = worldToScreenY(kp.y, height);
                    if (px < -8 || px > width + 8 || py < -8 || py > height + 8) return;
                    ctx.beginPath();
                    ctx.arc(px, py, 4.5, 0, Math.PI * 2);
                    ctx.fillStyle = isLight ? '#ffffff' : '#0f1015';
                    ctx.fill();
                    ctx.lineWidth = 2;
                    ctx.strokeStyle = act.color;
                    ctx.stroke();
                    if (kp.kind === 'max' || kp.kind === 'min') {
                        ctx.beginPath();
                        ctx.arc(px, py, 1.6, 0, Math.PI * 2);
                        ctx.fillStyle = act.color;
                        ctx.fill();
                    }
                });
            }
        }

        // Tangent line at trace point
        if (settings.tangent && tracePoint && Number.isFinite(tracePoint.slope)) {
            const m = tracePoint.slope;
            const y1 = tracePoint.y + m * (xMin - tracePoint.x);
            const y2 = tracePoint.y + m * (xMax - tracePoint.x);
            ctx.save();
            ctx.strokeStyle = tracePoint.color;
            ctx.globalAlpha = 0.85;
            ctx.lineWidth = 1.5;
            ctx.setLineDash([6, 4]);
            ctx.beginPath();
            ctx.moveTo(0, worldToScreenY(y1, height));
            ctx.lineTo(width, worldToScreenY(y2, height));
            ctx.stroke();
            ctx.restore();
        }

        // Trace Dot & Crosshair
        if (tracePoint) {
            const px = worldToScreenX(tracePoint.x, width);
            const py = worldToScreenY(tracePoint.y, height);
            if (px >= -20 && px <= width + 20 && py >= -20 && py <= height + 20) {
                ctx.save();
                ctx.strokeStyle = isLight ? 'rgba(15, 23, 42, 0.28)' : 'rgba(255, 255, 255, 0.32)';
                ctx.lineWidth = 1;
                ctx.setLineDash([3, 3]);
                ctx.beginPath();
                ctx.moveTo(px, 0);
                ctx.lineTo(px, height);
                ctx.moveTo(0, py);
                ctx.lineTo(width, py);
                ctx.stroke();
                ctx.restore();

                ctx.beginPath();
                ctx.arc(px, py, 6, 0, Math.PI * 2);
                ctx.fillStyle = tracePoint.color;
                ctx.fill();
                ctx.lineWidth = 2;
                ctx.strokeStyle = isLight ? '#ffffff' : '#0f1015';
                ctx.stroke();
            }
        }

        ctx.restore();
        syncPanel();
    }

    /* ======================================================================
       Polar / Parametric sampling & drawing
       ====================================================================== */
    function specialSamples(ev) {
        const full = angleDeg ? 360 : 2 * Math.PI;
        const out = [];
        const safe = (f, t) => { try { const v = f(t); return Number.isFinite(v) ? v : NaN; } catch (e) { return NaN; } };
        if (ev.isPolar) {
            const N = 2400, tMax = full * 3;
            for (let i = 0; i <= N; i++) {
                const th = tMax * i / N;
                const r = safe(ev.fr, th);
                const rad = angleDeg ? th * Math.PI / 180 : th;
                out.push(Number.isFinite(r) ? { x: r * Math.cos(rad), y: r * Math.sin(rad) } : null);
            }
        } else {
            const N = 1600;
            for (let i = 0; i <= N; i++) {
                const t = full * i / N;
                const x = safe(ev.fx, t), y = safe(ev.fy, t);
                out.push(Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null);
            }
        }
        return out;
    }

    function drawSpecialCurve(ev, width, height) {
        ctx.beginPath();
        let down = false;
        specialSamples(ev).forEach((p) => {
            if (!p) { down = false; return; }
            const px = worldToScreenX(p.x, width);
            const py = worldToScreenY(p.y, height);
            if (Math.abs(px) > 1e6 || Math.abs(py) > 1e6) { down = false; return; }
            if (down) ctx.lineTo(px, py); else ctx.moveTo(px, py);
            down = true;
        });
        ctx.stroke();
    }

    /* ======================================================================
       Analysis: roots, y-intercept, local extrema, derivative, integral
       ====================================================================== */
    function isPlain(ev) {
        return !!ev && !ev.isVertical && !ev.isImplicit && !ev.isInequality && !ev.isParametric && !ev.isPolar;
    }
    function safeEval(f, x) {
        try { const v = f(x); return typeof v === 'number' && Number.isFinite(v) ? v : NaN; } catch (e) { return NaN; }
    }

    function analyzeFunction(fnItem, x0, x1, ySpan) {
        const ev = fnItem.compiled;
        if (!isPlain(ev) || !(x1 > x0)) return [];
        const key = [fnItem.expr, angleDeg, x0.toFixed(5), x1.toFixed(5), ySpan.toFixed(5), JSON.stringify(params)].join('|');
        const cached = analysisCache.get(fnItem.id);
        if (cached && cached.key === key) return cached.pts;

        const N = 480;
        const h = (x1 - x0) / N;
        const xs = new Array(N + 1), ys = new Array(N + 1);
        for (let i = 0; i <= N; i++) { xs[i] = x0 + h * i; ys[i] = safeEval(ev, xs[i]); }
        const pts = [];
        const add = (kind, x, y) => { if (pts.length < 30) pts.push({ kind, x, y, fnId: fnItem.id, color: fnItem.color }); };

        // Roots
        for (let i = 0; i < N; i++) {
            const a = ys[i], b = ys[i + 1];
            if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
            if (a === 0) { add('root', xs[i], 0); continue; }
            if (a * b < 0) {
                let lo = xs[i], hi = xs[i + 1], vlo = a;
                for (let k = 0; k < 45; k++) {
                    const mid = (lo + hi) / 2;
                    const vm = safeEval(ev, mid);
                    if (!Number.isFinite(vm)) break;
                    if (vlo * vm <= 0) hi = mid; else { lo = mid; vlo = vm; }
                }
                const xr = (lo + hi) / 2;
                const yr = safeEval(ev, xr);
                if (Number.isFinite(yr) && Math.abs(yr) < 1e-6 * Math.max(1, Math.abs(a), Math.abs(b))) add('root', xr, 0);
            }
        }

        // y-intercept
        if (x0 <= 0 && x1 >= 0) {
            const y0 = safeEval(ev, 0);
            if (Number.isFinite(y0) && !pts.some((p) => p.kind === 'root' && Math.abs(p.x) < 1e-9)) add('yint', 0, y0);
        }

        // Local extrema (reject asymptote jumps relative to visible y span)
        const jumpLimit = 0.35 * ySpan;
        for (let i = 1; i < N; i++) {
            const p = ys[i - 1], c = ys[i], n = ys[i + 1];
            if (!Number.isFinite(p) || !Number.isFinite(c) || !Number.isFinite(n)) continue;
            const isMax = c > p && c >= n;
            const isMin = c < p && c <= n;
            if (!isMax && !isMin) continue;
            if (Math.abs(c - p) > jumpLimit || Math.abs(c - n) > jumpLimit) continue;
            let lo = xs[i - 1], hi = xs[i + 1];
            const sgn = isMax ? 1 : -1;
            for (let k = 0; k < 50; k++) {
                const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3;
                const f1 = safeEval(ev, m1), f2 = safeEval(ev, m2);
                if (!Number.isFinite(f1) || !Number.isFinite(f2)) break;
                if (sgn * f1 < sgn * f2) lo = m1; else hi = m2;
            }
            const xm = (lo + hi) / 2;
            const ym = safeEval(ev, xm);
            if (!Number.isFinite(ym)) continue;
            if (Math.abs(ym - c) > jumpLimit) continue;
            if (pts.some((q) => (q.kind === 'max' || q.kind === 'min') && Math.abs(q.x - xm) < h * 1.5)) continue;
            add(isMax ? 'max' : 'min', xm, Math.abs(ym) < 1e-10 ? 0 : ym);
        }

        analysisCache.set(fnItem.id, { key, pts });
        return pts;
    }

    function derivativeAt(f, x) {
        const h = 1e-5 * Math.max(1, Math.abs(x));
        const d = (safeEval(f, x + h) - safeEval(f, x - h)) / (2 * h);
        return Number.isFinite(d) ? d : NaN;
    }

    function attachSlope(pt) {
        if (!pt) return pt;
        const fn = functions.find((f) => f.id === pt.fnId);
        if (fn && isPlain(fn.compiled) && !pt.isSpecial) {
            const d = derivativeAt(fn.compiled, pt.x);
            pt.slope = Math.abs(d) < 1e-6 ? 0 : d;
        }
        return pt;
    }

    function integrate(f, a, b) {
        if (a === b) return 0;
        const n = 2000; // Simpson (even)
        const h = (b - a) / n;
        let sum = safeEval(f, a) + safeEval(f, b);
        if (!Number.isFinite(sum)) return NaN;
        for (let i = 1; i < n; i++) {
            const v = safeEval(f, a + h * i);
            if (!Number.isFinite(v)) return NaN;
            sum += v * (i % 2 ? 4 : 2);
        }
        return sum * h / 3;
    }

    function drawIntegralShade(width, height) {
        if (!settings.integral) return;
        const act = functions.find((f) => f.id === activeFnId);
        if (!act || !act.visible || !isPlain(act.compiled)) return;
        let a = settings.intA, b = settings.intB;
        if (!Number.isFinite(a) || !Number.isFinite(b) || a === b) return;
        if (a > b) { const t = a; a = b; b = t; }
        const px0 = Math.max(0, worldToScreenX(a, width));
        const px1 = Math.min(width, worldToScreenX(b, width));
        if (px1 <= px0) return;
        const baseY = worldToScreenY(0, height);
        ctx.save();
        ctx.fillStyle = act.color;
        ctx.globalAlpha = 0.24;
        ctx.beginPath();
        let started = false;
        for (let px = px0; px <= px1 + 0.01; px += 1.5) {
            const wy = safeEval(act.compiled, screenToWorldX(Math.min(px, px1), width));
            if (!Number.isFinite(wy)) continue;
            const py = Math.max(-height, Math.min(height * 2, worldToScreenY(wy, height)));
            if (!started) { ctx.moveTo(px, baseY); started = true; }
            ctx.lineTo(px, py);
        }
        if (started) { ctx.lineTo(px1, baseY); ctx.closePath(); ctx.fill(); }
        ctx.restore();
    }

    /* ======================================================================
       Exact / Surd / Fraction / Pi Coordinate Formatter
       ====================================================================== */
    function gcd(a, b) {
        a = Math.abs(a);
        b = Math.abs(b);
        while (b) {
            const t = b;
            b = a % b;
            a = t;
        }
        return a || 1;
    }

    function formatExactMath(val) {
        if (Math.abs(val) < 1e-7) return '0';
        const sign = val < 0 ? '−' : '';
        const abs = Math.abs(val);

        // 1. Integer
        const rounded = Math.round(abs);
        if (Math.abs(abs - rounded) < 1e-5) {
            return sign + rounded;
        }

        // 2. Simple fraction p/q (q <= 12)
        for (let q = 2; q <= 12; q++) {
            const p = Math.round(abs * q);
            if (Math.abs(abs - p / q) < 1e-4) {
                const g = gcd(p, q);
                return `${sign}${p / g}/${q / g}`;
            }
        }

        // 3. Pi multiple (p/q)π (q <= 6)
        const piRatio = abs / Math.PI;
        for (let q = 1; q <= 6; q++) {
            const p = Math.round(piRatio * q);
            if (p > 0 && Math.abs(piRatio - p / q) < 1e-4) {
                const g = gcd(p, q);
                const np = p / g;
                const nq = q / g;
                const coeff = np === 1 ? '' : String(np);
                return nq === 1 ? `${sign}${coeff}π` : `${sign}${coeff}π/${nq}`;
            }
        }

        // 4. Surd (p/q)√n for common radicands
        const radicands = [2, 3, 5, 6, 7, 10];
        for (const n of radicands) {
            const r = Math.sqrt(n);
            const ratio = abs / r;
            for (let q = 1; q <= 6; q++) {
                const p = Math.round(ratio * q);
                if (p > 0 && Math.abs(ratio - p / q) < 1e-4) {
                    const g = gcd(p, q);
                    const np = p / g;
                    const nq = q / g;
                    const coeff = np === 1 ? '' : String(np);
                    return nq === 1 ? `${sign}${coeff}√${n}` : `${sign}${coeff}√${n}/${nq}`;
                }
            }
        }

        return sign + parseFloat(abs.toFixed(3));
    }

    /* ======================================================================
       Trace Lookup, Intersection Detection & Readout
       ====================================================================== */
    function updateTraceReadout() {
        const el = document.getElementById('graph-trace-readout');
        if (!el) return;
        if (!tracePoint) {
            el.classList.remove('active');
            el.textContent = '';
            return;
        }
        const xStr = formatExactMath(tracePoint.x);
        const yStr = formatExactMath(tracePoint.y);
        const labels = {
            root: t('graphLblRoot', 'Root '),
            yint: t('graphLblYint', 'y-int '),
            max: t('graphLblMax', 'Max '),
            min: t('graphLblMin', 'Min ')
        };
        const prefix = tracePoint.isIntersection ? '✕ ' : (labels[tracePoint.kind] || '');
        let text = `${prefix}(${xStr}, ${yStr})`;
        if (Number.isFinite(tracePoint.slope)) text += `  dy/dx=${formatExactMath(tracePoint.slope)}`;
        el.textContent = text;
        el.style.borderColor = tracePoint.color;
        el.classList.add('active');
    }

    function findNearestIntersection(tapPx, tapPy) {
        if (!canvas) return null;
        const dpr = Math.min(window.devicePixelRatio || 1, 3);
        const width = canvas.width / dpr;
        const height = canvas.height / dpr;
        const visible = functions.filter((f) => f.visible && f.compiled);
        if (visible.length < 2) return null;

        let best = null;
        let bestDist = 26;

        for (let i = 0; i < visible.length; i++) {
            for (let j = i + 1; j < visible.length; j++) {
                const f1 = visible[i].compiled;
                const f2 = visible[j].compiled;
                for (let dx = -24; dx <= 22; dx += 2) {
                    const px1 = tapPx + dx;
                    const px2 = px1 + 2;
                    const wx1 = screenToWorldX(px1, width);
                    const wx2 = screenToWorldX(px2, width);
                    let d1, d2;
                    try {
                        d1 = f1(wx1) - f2(wx1);
                        d2 = f1(wx2) - f2(wx2);
                    } catch (e) { continue; }
                    if (!Number.isFinite(d1) || !Number.isFinite(d2)) continue;
                    if (d1 === 0 || d1 * d2 <= 0) {
                        // Bisection refinement
                        let lo = wx1, hi = wx2, vlo = d1;
                        for (let iter = 0; iter < 16; iter++) {
                            const mid = (lo + hi) / 2;
                            const vmid = f1(mid) - f2(mid);
                            if (!Number.isFinite(vmid)) break;
                            if (vlo * vmid <= 0) { hi = mid; }
                            else { lo = mid; vlo = vmid; }
                        }
                        const ix = (lo + hi) / 2;
                        const iy = f1(ix);
                        if (!Number.isFinite(iy)) continue;
                        const ipx = worldToScreenX(ix, width);
                        const ipy = worldToScreenY(iy, height);
                        const dist = Math.hypot(ipx - tapPx, ipy - tapPy);
                        if (dist < bestDist) {
                            bestDist = dist;
                            best = {
                                fnId: visible[i].id,
                                color: '#ffd54f',
                                x: ix,
                                y: iy,
                                isIntersection: true
                            };
                        }
                    }
                }
            }
        }
        return best;
    }

    function findNearestCurvePoint(tapPx, tapPy) {
        return attachSlope(findNearestCurvePointRaw(tapPx, tapPy));
    }

    function findNearestCurvePointRaw(tapPx, tapPy) {
        const inter = findNearestIntersection(tapPx, tapPy);
        if (inter) return inter;
        if (!canvas) return null;
        const dpr = Math.min(window.devicePixelRatio || 1, 3);
        const width = canvas.width / dpr;
        const height = canvas.height / dpr;

        // Snap to roots / intercepts / extrema
        if (settings.keyPoints) {
            const xMin = screenToWorldX(0, width), xMax = screenToWorldX(width, width);
            const ySpan = screenToWorldY(0, height) - screenToWorldY(height, height);
            let snap = null, snapDist = 20;
            functions.forEach((fnItem) => {
                if (!fnItem.visible || !fnItem.compiled) return;
                analyzeFunction(fnItem, xMin, xMax, ySpan).forEach((kp) => {
                    const d = Math.hypot(worldToScreenX(kp.x, width) - tapPx, worldToScreenY(kp.y, height) - tapPy);
                    if (d < snapDist) { snapDist = d; snap = Object.assign({}, kp); }
                });
            });
            if (snap) return snap;
        }

        const maxDist = 28;
        let best = null;
        let bestDist = maxDist;

        // Polar / parametric curves
        functions.forEach((fnItem) => {
            if (!fnItem.visible || !fnItem.compiled) return;
            if (!fnItem.compiled.isPolar && !fnItem.compiled.isParametric) return;
            specialSamples(fnItem.compiled).forEach((p) => {
                if (!p) return;
                const d = Math.hypot(worldToScreenX(p.x, width) - tapPx, worldToScreenY(p.y, height) - tapPy);
                if (d < bestDist) {
                    bestDist = d;
                    best = { fnId: fnItem.id, color: fnItem.color, x: p.x, y: p.y, isSpecial: true };
                }
            });
        });

        functions.forEach((fnItem) => {
            if (!fnItem.visible || !fnItem.compiled) return;
            for (let dx = -12; dx <= 12; dx += 2) {
                const px = tapPx + dx;
                const wx = screenToWorldX(px, width);
                let wy;
                try {
                    wy = fnItem.compiled(wx);
                } catch (e) {
                    continue;
                }
                if (typeof wy !== 'number' || !Number.isFinite(wy)) continue;
                const py = worldToScreenY(wy, height);
                const dist = Math.hypot(px - tapPx, py - tapPy);
                if (dist < bestDist) {
                    bestDist = dist;
                    best = {
                        fnId: fnItem.id,
                        color: fnItem.color,
                        x: wx,
                        y: wy
                    };
                }
            }
        });
        return best;
    }

    /* ======================================================================
       Function List UI
       ====================================================================== */
    /* ======================================================================
       Pretty Handwritten Math Formatter (Fractions, Superscripts, Roots)
       ====================================================================== */
    function escapeHtml(str) {
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function formatPrettyMathHTML(raw) {
        const trimmed = String(raw || '').trim();
        if (!trimmed) return '<span class="graph-fn-placeholder">f(x)</span>';

        let s = escapeHtml(trimmed)
            .replace(/\bpi\b/gi, 'π')
            .replace(/\*/g, '·')
            .replace(/×/g, '·')
            .replace(/÷/g, '/')
            .replace(/-/g, '−');

        // Stacked fractions: (a)/(b) or token/token
        s = s.replace(/\(([^()]+)\)\s*\/\s*\(([^()]+)\)/g, (_, num, den) =>
            `<span class="math-frac"><span class="math-frac-num">${num}</span><span class="math-frac-den">${den}</span></span>`
        );
        s = s.replace(/([a-zA-Z0-9πe.]+)\s*\/\s*([a-zA-Z0-9πe.]+)/g, (_, num, den) =>
            `<span class="math-frac"><span class="math-frac-num">${num}</span><span class="math-frac-den">${den}</span></span>`
        );

        // Subscripts for log_base: log_2(x) -> log<sub>2</sub>(x)
        s = s.replace(/\blog_([0-9.\u0000]*)/g, (_, base) => {
            if (!base) return 'log';
            const withSubCaret = base.replace('\u0000', '<span class="math-caret is-sub"></span>');
            return `log<sub>${withSubCaret}</sub>`;
        });

        // Superscripts: ^(expr) or ^token
        s = s.replace(/\^\(([^()]+)\)/g, (_, exp) => `<sup>${exp.replace('\u0000', '<span class="math-caret is-sup"></span>')}</sup>`);
        s = s.replace(/\^([a-zA-Z0-9πe.\-−\u0000]+)/g, (_, exp) => `<sup>${exp.replace('\u0000', '<span class="math-caret is-sup"></span>')}</sup>`);

        // Square root: sqrt(expr) or √(expr)
        s = s.replace(/(?:sqrt|√)\(([^()]+)\)/gi, '<span class="math-sqrt">√<span class="math-sqrt-body">$1</span></span>');

        s = s.replace(/\u0000/g, '<span class="math-caret"></span>');
        return s;
    }

    function compileAllFunctions() {
        functions.forEach((fnItem) => {
            try {
                fnItem.compiled = compileExpression(fnItem.expr);
                fnItem.error = false;
            } catch (e) {
                fnItem.compiled = null;
                fnItem.error = !!fnItem.expr.trim();
            }
        });
    }

    function renderFunctionList() {
        const listEl = document.getElementById('graph-fn-list');
        if (!listEl) return;
        listEl.innerHTML = '';

        functions.forEach((fnItem, index) => {
            const row = document.createElement('div');
            row.className = 'graph-fn-row' + (fnItem.id === activeFnId ? ' active' : '') + (fnItem.error ? ' has-error' : '');
            row.dataset.id = fnItem.id;

            const dotBtn = document.createElement('button');
            dotBtn.type = 'button';
            dotBtn.className = 'graph-fn-dot' + (fnItem.visible ? '' : ' muted');
            dotBtn.style.backgroundColor = fnItem.visible ? fnItem.color : 'transparent';
            dotBtn.style.borderColor = fnItem.color;
            dotBtn.title = t('graphCustomColorTitle', 'Customize line color');
            dotBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (window.bCalcColorPicker && typeof window.bCalcColorPicker.open === 'function') {
                    window.bCalcColorPicker.open(fnItem.color, dotBtn, (hex) => {
                        fnItem.color = hex;
                        fnItem.visible = true;
                        dotBtn.classList.remove('muted');
                        dotBtn.style.backgroundColor = hex;
                        dotBtn.style.borderColor = hex;
                        saveFunctions();
                        scheduleDraw();
                    });
                } else {
                    fnItem.visible = !fnItem.visible;
                    saveFunctions();
                    renderFunctionList();
                    scheduleDraw();
                }
            });

            const input = document.createElement('input');
            input.type = 'text';
            input.className = 'graph-fn-input';
            input.value = fnItem.expr;
            input.spellcheck = false;
            input.autocomplete = 'off';
            input.placeholder = 'sin(x)';
            input.dataset.fnId = fnItem.id;

            const prettyEl = document.createElement('div');
            prettyEl.className = 'graph-fn-pretty';
            prettyEl.innerHTML = formatPrettyMathHTML(fnItem.expr);

            prettyEl.addEventListener('click', () => {
                row.classList.add('is-editing');
                input.focus();
            });

            function syncLiveSubCaret() {
                const val = input.value;
                if (row.classList.contains('is-editing')) {
                    row.classList.add('has-sub-caret');
                    const pos = input.selectionStart ?? val.length;
                    const withMarker = val.slice(0, pos) + '\u0000' + val.slice(pos);
                    prettyEl.innerHTML = formatPrettyMathHTML(withMarker);
                } else {
                    row.classList.remove('has-sub-caret');
                }
            }

            input.addEventListener('focus', () => {
                activeFnId = fnItem.id;
                focusedInput = input;
                row.classList.add('is-editing');
                listEl.querySelectorAll('.graph-fn-row').forEach((r) => {
                    r.classList.toggle('active', Number(r.dataset.id) === activeFnId);
                });
                syncLiveSubCaret();
            });

            input.addEventListener('blur', () => {
                row.classList.remove('is-editing', 'has-sub-caret');
                prettyEl.innerHTML = formatPrettyMathHTML(fnItem.expr);
            });

            input.addEventListener('keydown', (e) => {
                if (e.key === 'Backspace') {
                    const start = input.selectionStart ?? input.value.length;
                    const end = input.selectionEnd ?? input.value.length;
                    const val = input.value;
                    if (start === end && (
                        /\blog$/.test(val.slice(0, start)) ||
                        (/\blog_[0-9.]*\($/.test(val.slice(0, start)) && val[start] === ')') ||
                        (/\blog_$/.test(val.slice(0, start)) && val.slice(start, start + 2) === '()') ||
                        (/(?:\b(?:sin|cos|tan|asin|acos|atan|ln|log|abs|sqrt)|√|\^)\($/.test(val.slice(0, start)) && val[start] === ')')
                    )) {
                        e.preventDefault();
                        handleEquationBackspace(input);
                    }
                } else if (e.key === 'ArrowRight') {
                    const start = input.selectionStart ?? input.value.length;
                    const end = input.selectionEnd ?? input.value.length;
                    const val = input.value;
                    // 若游標在 log_2|() 的底數區，按右方向鍵直接跳進括號內 log_2(|)
                    if (start === end && /\blog_[0-9.]*$/.test(val.slice(0, start)) && val.slice(start, start + 2) === '()') {
                        e.preventDefault();
                        input.setSelectionRange(start + 1, start + 1);
                    }
                }
            });

            input.addEventListener('keyup', syncLiveSubCaret);
            input.addEventListener('click', syncLiveSubCaret);

            input.addEventListener('input', () => {
                fnItem.expr = input.value;
                syncLiveSubCaret();
                try {
                    fnItem.compiled = compileExpression(fnItem.expr);
                    fnItem.error = false;
                } catch (e) {
                    fnItem.compiled = null;
                    fnItem.error = !!fnItem.expr.trim();
                }
                row.classList.toggle('has-error', fnItem.error);
                prettyEl.innerHTML = formatPrettyMathHTML(fnItem.expr);
                saveFunctions();
                renderParamSliders(false);
                tracePoint = null;
                updateTraceReadout();
                scheduleDraw();
            });

            row.appendChild(dotBtn);
            row.appendChild(prettyEl);
            row.appendChild(input);

            if (functions.length > 1) {
                const delBtn = document.createElement('button');
                delBtn.type = 'button';
                delBtn.className = 'graph-fn-del';
                delBtn.textContent = '×';
                delBtn.setAttribute('aria-label', 'Remove function');
                delBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    functions = functions.filter((f) => f.id !== fnItem.id);
                    if (activeFnId === fnItem.id) {
                        activeFnId = functions[0]?.id || null;
                    }
                    if (focusedInput === input) focusedInput = null;
                    saveFunctions();
                    tracePoint = null;
                    updateTraceReadout();
                    renderFunctionList();
                    scheduleDraw();
                });
                row.appendChild(delBtn);
            }

            listEl.appendChild(row);
        });

        const addBtn = document.getElementById('btn-graph-add-fn');
        const abcBtn = document.getElementById('btn-graph-abc');
        if (abcBtn) {
            abcBtn.addEventListener('click', () => {
                const kbd = document.getElementById('main-keyboard');
                if (!kbd) return;
                let bar = document.getElementById('graph-abc-bar');
                if (bar) {
                    bar.remove();
                    abcBtn.classList.remove('on');
                    kbd.classList.remove('abc-active');
                    return;
                }
                const listEl = document.getElementById('graph-fn-list');
                bar = document.createElement('div');
                bar.id = 'graph-abc-bar';
                bar.className = 'graph-abc-bar';
                'abcdefghijklmnopqrstuvwxyz'.split('').forEach((ch) => {
                    const k = document.createElement('button');
                    k.type = 'button';
                    k.className = 'graph-abc-key';
                    k.textContent = ch;
                    k.addEventListener('mousedown', (e) => e.preventDefault());
                    k.addEventListener('click', () => {
                        if (!focusedInput || !document.body.contains(focusedInput)) {
                            const firstInput = listEl && listEl.querySelector('.graph-fn-input');
                            if (firstInput) {
                                firstInput.focus();
                                focusedInput = firstInput;
                            }
                        }
                        if (focusedInput) {
                            insertAtCursor(focusedInput, ch);
                            focusedInput.focus();
                        }
                    });
                    bar.appendChild(k);
                });
                kbd.appendChild(bar);
                abcBtn.classList.add('on');
                kbd.classList.add('abc-active');
            });
        }
        if (addBtn) {
            addBtn.style.display = functions.length >= 5 ? 'none' : '';
        }
        renderParamSliders(true);
    }

    let lastParamKeysSig = '';
    function renderParamSliders(forceRebuild) {
        const slidersEl = document.getElementById('graph-sliders-list');
        if (!slidersEl) return;

        const activeParams = [];
        const seen = new Set();
        functions.forEach((fnItem) => {
            if (!fnItem.compiled || !fnItem.compiled.usedParams) return;
            fnItem.compiled.usedParams.forEach((pName) => {
                if (!seen.has(pName)) {
                    seen.add(pName);
                    activeParams.push(pName);
                }
            });
        });

        const sig = activeParams.join(',');
        if (!forceRebuild && sig === lastParamKeysSig) return;
        lastParamKeysSig = sig;
        slidersEl.innerHTML = '';

        if (!activeParams.length) return;

        activeParams.forEach((pName) => {
            if (params[pName] === undefined) params[pName] = 1;
            const minVal = -10;
            const maxVal = 10;
            const stepVal = 0.1;

            const row = document.createElement('div');
            row.className = 'graph-slider-row';

            const label = document.createElement('span');
            label.className = 'graph-slider-label';
            const fmtVal = (v) => `${pName} = ${Number(v.toFixed(2))}`;
            label.textContent = fmtVal(params[pName]);

            const track = document.createElement('div');
            track.className = 'lg-range';
            track.setAttribute('role', 'slider');
            track.setAttribute('aria-label', pName);
            track.setAttribute('aria-valuemin', String(minVal));
            track.setAttribute('aria-valuemax', String(maxVal));

            const rail = document.createElement('div');
            rail.className = 'lg-range-rail';

            const fill = document.createElement('div');
            fill.className = 'lg-range-fill';

            const thumb = document.createElement('div');
            thumb.className = 'lg-range-thumb';

            track.appendChild(rail);
            track.appendChild(fill);
            track.appendChild(thumb);

            const applyValue = (rawVal) => {
                const clamped = Math.max(minVal, Math.min(maxVal, rawVal));
                const snapped = Math.round(clamped / stepVal) * stepVal;
                params[pName] = Number(snapped.toFixed(2));
                const pct = ((params[pName] - minVal) / (maxVal - minVal)) * 100;
                fill.style.width = `${pct.toFixed(2)}%`;
                thumb.style.left = `${pct.toFixed(2)}%`;
                label.textContent = fmtVal(params[pName]);
                track.setAttribute('aria-valuenow', String(params[pName]));
            };

            applyValue(params[pName]);

            let dragging = false;
            const updateFromClientX = (clientX) => {
                const rect = track.getBoundingClientRect();
                if (rect.width <= 0) return;
                const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
                applyValue(minVal + ratio * (maxVal - minVal));
                analysisCache.clear();
                scheduleDraw();
            };

            const onPointerMove = (e) => {
                if (!dragging) return;
                updateFromClientX(e.clientX);
            };

            const onPointerUp = () => {
                if (!dragging) return;
                dragging = false;
                track.classList.remove('is-liquid-active');
                window.removeEventListener('pointermove', onPointerMove);
                window.removeEventListener('pointerup', onPointerUp);
                window.removeEventListener('pointercancel', onPointerUp);
            };

            track.addEventListener('pointerdown', (e) => {
                if (e.button && e.button !== 0) return;
                e.preventDefault();
                dragging = true;
                track.classList.add('is-liquid-active');
                if (window.LiquidGlass && typeof window.LiquidGlass.refresh === 'function') {
                    window.LiquidGlass.refresh();
                }
                updateFromClientX(e.clientX);
                window.addEventListener('pointermove', onPointerMove);
                window.addEventListener('pointerup', onPointerUp);
                window.addEventListener('pointercancel', onPointerUp);
            });

            row.appendChild(label);
            row.appendChild(track);
            slidersEl.appendChild(row);
        });

        if (window.LiquidGlass && typeof window.LiquidGlass.refresh === 'function') {
            window.LiquidGlass.refresh();
        }
    }

    function addFunction(initialExpr = '') {
        if (functions.length >= 5) return;
        const usedColors = new Set(functions.map((f) => f.color));
        const nextColor = PALETTE.find((c) => !usedColors.has(c)) || PALETTE[functions.length % PALETTE.length];
        const nextId = Math.max(0, ...functions.map((f) => f.id)) + 1;
        const newItem = {
            id: nextId,
            expr: initialExpr,
            color: nextColor,
            visible: true
        };
        functions.push(newItem);
        activeFnId = nextId;
        compileAllFunctions();
        saveFunctions();
        renderFunctionList();
        scheduleDraw();

        const newInput = document.querySelector(`.graph-fn-input[data-fn-id="${nextId}"]`);
        if (newInput) {
            newInput.focus();
            focusedInput = newInput;
        }
    }

    function plotExpression(expr) {
        if (!expr || !String(expr).trim()) return;
        const target = functions.find((f) => f.id === activeFnId) || functions[0];
        if (!target) {
            addFunction(expr);
            return;
        }
        target.expr = String(expr).trim();
        target.visible = true;
        compileAllFunctions();
        saveFunctions();
        renderFunctionList();
        tracePoint = null;
        updateTraceReadout();
        scheduleDraw();
    }

    /* ======================================================================
       Route Scientific Keypad Input into Focused Function Input
       ====================================================================== */
    function insertAtCursor(input, text) {
        const start = input.selectionStart ?? input.value.length;
        const end = input.selectionEnd ?? input.value.length;
        const val = input.value;
        input.value = val.slice(0, start) + text + val.slice(end);
        const nextPos = start + text.length;
        input.setSelectionRange(nextPos, nextPos);
        input.dispatchEvent(new Event('input', { bubbles: true }));
    }

    function handleEquationBackspace(inputEl) {
        const start = inputEl.selectionStart ?? inputEl.value.length;
        const end = inputEl.selectionEnd ?? inputEl.value.length;
        if (start !== end) {
            inputEl.value = inputEl.value.slice(0, start) + inputEl.value.slice(end);
            inputEl.setSelectionRange(start, start);
        } else if (start > 0) {
            const before = inputEl.value.slice(0, start);
            const after = inputEl.value.slice(start);
            // 1. 游標在 log_2(|) 空括號內 -> 整組刪除 log_2()
            const emptyArgMatch = before.match(/\blog_[0-9.]*\($/);
            if (emptyArgMatch && after.startsWith(')')) {
                const nextPos = start - emptyArgMatch[0].length;
                inputEl.value = inputEl.value.slice(0, nextPos) + after.slice(1);
                inputEl.setSelectionRange(nextPos, nextPos);
            } else if (/\blog_$/.test(before) && after.startsWith('()')) {
                // 2. 游標在 log_|() 空底數位置 -> 整組刪除 log_()
                const nextPos = start - 4;
                inputEl.value = inputEl.value.slice(0, nextPos) + after.slice(2);
                inputEl.setSelectionRange(nextPos, nextPos);
            } else {
                // 3. 游標在 sin(|)、ln(|)、log(|)、√(|)、^(|) 空括號內 -> 整組刪除
                const emptyFnMatch = before.match(/(?:\b(?:sin|cos|tan|asin|acos|atan|ln|log|abs|sqrt)|√|\^)\($/);
                if (emptyFnMatch && after.startsWith(')')) {
                    const nextPos = start - emptyFnMatch[0].length;
                    inputEl.value = inputEl.value.slice(0, nextPos) + after.slice(1);
                    inputEl.setSelectionRange(nextPos, nextPos);
                } else {
                    const delLen = /\blog$/.test(before) ? 3 : 1;
                    const nextPos = Math.max(0, start - delLen);
                    inputEl.value = inputEl.value.slice(0, nextPos) + after;
                    inputEl.setSelectionRange(nextPos, nextPos);
                }
            }
        }
        inputEl.dispatchEvent(new Event('input', { bubbles: true }));
    }

    function handleCalculatorKey(funcName, param) {
        if (!focusedInput || !document.body.contains(focusedInput)) return false;

        if (funcName === 'inputLogBase') {
            const start = focusedInput.selectionStart ?? focusedInput.value.length;
            insertAtCursor(focusedInput, 'log_()');
            focusedInput.setSelectionRange(start + 4, start + 4);
            focusedInput.focus();
            return true;
        }
        if (funcName === 'inputFunction') {
            const start = focusedInput.selectionStart ?? focusedInput.value.length;
            const baseFn = param === 'sqrt(' ? '√(' : (param || '');
            const token = baseFn.endsWith('(') ? baseFn + ')' : baseFn;
            insertAtCursor(focusedInput, token);
            if (baseFn.endsWith('(')) {
                focusedInput.setSelectionRange(start + baseFn.length, start + baseFn.length);
            }
            focusedInput.focus();
            return true;
        }
        if (funcName === 'inputOperator' && param === '^') {
            const start = focusedInput.selectionStart ?? focusedInput.value.length;
            insertAtCursor(focusedInput, '^()');
            focusedInput.setSelectionRange(start + 2, start + 2);
            focusedInput.focus();
            return true;
        }
        if (funcName === 'inputNum' || funcName === 'inputOperator' || funcName === 'inputConstant' || funcName === 'inputVarX' || funcName === 'inputVarY') {
            let token = param || '';
            if (funcName === 'inputVarX') token = 'x';
            else if (funcName === 'inputVarY') token = 'y';
            insertAtCursor(focusedInput, token);
            focusedInput.focus();
            return true;
        }
        if (funcName === 'inputPower') {
            insertAtCursor(focusedInput, param || '^2');
            focusedInput.focus();
            return true;
        }
        if (funcName === 'inputParenthesis') {
            const val = focusedInput.value;
            const openCount = (val.match(/\(/g) || []).length;
            const closeCount = (val.match(/\)/g) || []).length;
            const lastChar = val.slice(-1);
            const tok = (openCount > closeCount && /[0-9xπe\)]/i.test(lastChar)) ? ')' : '(';
            insertAtCursor(focusedInput, tok);
            focusedInput.focus();
            return true;
        }
        if (funcName === 'backspace') {
            handleEquationBackspace(focusedInput);
            focusedInput.focus();
            return true;
        }
        if (funcName === 'clearAll') {
            focusedInput.value = '';
            focusedInput.dispatchEvent(new Event('input', { bubbles: true }));
            focusedInput.focus();
            return true;
        }
        if (funcName === 'evaluateExpr') {
            insertAtCursor(focusedInput, '=');
            focusedInput.focus();
            return true;
        }
        return false;
    }

    /* ======================================================================
       Canvas Pan, Wheel Zoom, Pinch Zoom & Tap-to-Trace
       ====================================================================== */
    function bindCanvasInteractions() {
        if (!canvas) return;
        const activePointers = new Map();
        let dragStart = null;
        let lastPinchDist = null;
        let lastPinchMid = null;
        let lastPinchVec = null;
        let movedDist = 0;

        canvas.addEventListener('pointerdown', (e) => {
            canvas.setPointerCapture(e.pointerId);
            activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (panelEl && !panelEl.hidden) closePanel();

            if (activePointers.size === 1) {
                dragStart = { x: e.clientX, y: e.clientY, cx: view.cx, cy: view.cy };
                movedDist = 0;
                lastPinchDist = null;
                lastPinchMid = null;
            } else if (activePointers.size === 2) {
                const pts = Array.from(activePointers.values());
                lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
                lastPinchMid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
                lastPinchVec = { ax: Math.abs(pts[1].x - pts[0].x), ay: Math.abs(pts[1].y - pts[0].y) };
                dragStart = null;
            } else if (activePointers.size === 0 && e.pointerType === 'mouse') {
                const rect = canvas.getBoundingClientRect();
                const hoverX = e.clientX - rect.left;
                const hoverY = e.clientY - rect.top;
                const nextTrace = findNearestCurvePoint(hoverX, hoverY);
                const same = (!tracePoint && !nextTrace) ||
                    (tracePoint && nextTrace && Math.abs(tracePoint.x - nextTrace.x) < 1e-6 && Math.abs(tracePoint.y - nextTrace.y) < 1e-6);
                if (!same) {
                    tracePoint = nextTrace;
                    updateTraceReadout();
                    scheduleDraw();
                }
            }
        });

        canvas.addEventListener('pointerleave', (e) => {
            if (e.pointerType === 'mouse') {
                activePointers.clear();
                dragStart = null;
                lastPinchDist = null;
                lastPinchMid = null;
            }
            if (activePointers.size === 0 && tracePoint) {
                tracePoint = null;
                updateTraceReadout();
                scheduleDraw();
            }
        });

        canvas.addEventListener('pointermove', (e) => {
            if (!activePointers.has(e.pointerId)) return;
            activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

            if (activePointers.size === 1 && dragStart) {
                const dx = e.clientX - dragStart.x;
                const dy = e.clientY - dragStart.y;
                movedDist = Math.max(movedDist, Math.hypot(dx, dy));
                view.cx = dragStart.cx - dx / view.sx;
                view.cy = dragStart.cy + dy / view.sy;
                scheduleDraw();
            } else if (activePointers.size === 2) {
                const pts = Array.from(activePointers.values());
                const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
                const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };

                const ax = Math.abs(pts[1].x - pts[0].x), ay = Math.abs(pts[1].y - pts[0].y);
                if (lastPinchDist && dist > 0) {
                    const rect = canvas.getBoundingClientRect();
                    const localX = mid.x - rect.left;
                    const localY = mid.y - rect.top;
                    let fx = dist / lastPinchDist, fy = fx;
                    // Axis-aligned pinch → independent X / Y zoom (like Desmos / GeoGebra)
                    if (lastPinchVec && ax > 2.2 * ay && ax > 30 && lastPinchVec.ax > 30) { fx = ax / lastPinchVec.ax; fy = 1; }
                    else if (lastPinchVec && ay > 2.2 * ax && ay > 30 && lastPinchVec.ay > 30) { fy = ay / lastPinchVec.ay; fx = 1; }
                    zoomAt(localX, localY, fx, fy);
                }
                lastPinchVec = { ax, ay };
                if (lastPinchMid) {
                    view.cx -= (mid.x - lastPinchMid.x) / view.sx;
                    view.cy += (mid.y - lastPinchMid.y) / view.sy;
                }
                lastPinchDist = dist;
                lastPinchMid = mid;
                movedDist = 99;
                scheduleDraw();
            }
        });

        function handlePointerEnd(e) {
            const wasSingleTap = activePointers.size === 1 && movedDist < 7;
            activePointers.delete(e.pointerId);

            if (wasSingleTap) {
                const rect = canvas.getBoundingClientRect();
                const tapX = e.clientX - rect.left;
                const tapY = e.clientY - rect.top;
                tracePoint = findNearestCurvePoint(tapX, tapY);
                updateTraceReadout();
                scheduleDraw();
            }

            if (activePointers.size === 1) {
                const remaining = Array.from(activePointers.values())[0];
                dragStart = { x: remaining.x, y: remaining.y, cx: view.cx, cy: view.cy };
            } else if (activePointers.size === 0) {
                dragStart = null;
                lastPinchDist = null;
                lastPinchMid = null;
            }
        }

        canvas.addEventListener('pointerup', handlePointerEnd);
        canvas.addEventListener('pointercancel', handlePointerEnd);

        canvas.addEventListener('wheel', (e) => {
            e.preventDefault();
            const rect = canvas.getBoundingClientRect();
            const localX = e.clientX - rect.left;
            const localY = e.clientY - rect.top;
            const factor = e.deltaY < 0 ? 1.14 : 1 / 1.14;
            // Shift = X axis only, Alt = Y axis only
            zoomAt(localX, localY, e.altKey ? 1 : factor, e.shiftKey ? 1 : factor);
            scheduleDraw();
        }, { passive: false });
    }

    function clampScale(v) { return Math.max(MIN_SCALE, Math.min(MAX_SCALE, v)); }

    function zoomAt(localX, localY, fx, fy) {
        if (!canvas) return;
        if (fy === undefined) fy = fx;
        const { w: width, h: height } = getCanvasSize();
        const wxBefore = screenToWorldX(localX, width);
        const wyBefore = screenToWorldY(localY, height);

        view.sx = clampScale(view.sx * fx);
        view.sy = clampScale(view.sy * fy);

        const wxAfter = screenToWorldX(localX, width);
        const wyAfter = screenToWorldY(localY, height);
        view.cx += wxBefore - wxAfter;
        view.cy += wyBefore - wyAfter;
    }

    function resetView() {
        view = { cx: 0, cy: 0, sx: 34, sy: 34 };
        tracePoint = null;
        updateTraceReadout();
        scheduleDraw();
    }

    /* ======================================================================
       Window presets (Xmin/Xmax/Ymin/Ymax), Zoom-Fit, 1:1 square
       ====================================================================== */
    function parseNumInput(str) {
        const t = String(str || '').trim();
        if (!t) return NaN;
        try {
            const f = compileExpression(t.replace(/π/g, 'pi'));
            const v = f ? f(0, 0) : NaN;
            return Number.isFinite(v) ? v : NaN;
        } catch (e) { return NaN; }
    }

    function applyWindow(x0, x1, y0, y1) {
        if (![x0, x1, y0, y1].every(Number.isFinite) || !(x1 > x0) || !(y1 > y0)) return false;
        const { w, h } = getCanvasSize();
        if (w <= 0 || h <= 0) return false;
        view.sx = clampScale(w / (x1 - x0));
        view.sy = clampScale(h / (y1 - y0));
        view.cx = (x0 + x1) / 2;
        view.cy = (y0 + y1) / 2;
        tracePoint = null;
        updateTraceReadout();
        scheduleDraw();
        return true;
    }

    function presetStandard() { applyWindow(-10, 10, -10, 10); }
    function presetTrig() {
        if (angleDeg) applyWindow(-360, 360, -2, 2);
        else applyWindow(-2 * Math.PI, 2 * Math.PI, -2, 2);
    }
    function squareView() {
        const s0 = Math.sqrt(view.sx * view.sy);
        view.sx = view.sy = clampScale(s0);
        scheduleDraw();
    }

    function fitView() {
        const { w, h } = getCanvasSize();
        if (w <= 0) return;
        const x0 = screenToWorldX(0, w), x1 = screenToWorldX(w, w);
        let ys = [], bx0 = Infinity, bx1 = -Infinity, by0 = Infinity, by1 = -Infinity, hasSpecial = false;
        functions.forEach((f) => {
            if (!f.visible || !f.compiled) return;
            if (isPlain(f.compiled)) {
                for (let i = 0; i <= 400; i++) {
                    const v = safeEval(f.compiled, x0 + (x1 - x0) * i / 400);
                    if (Number.isFinite(v)) ys.push(v);
                }
            } else if (f.compiled.isPolar || f.compiled.isParametric) {
                hasSpecial = true;
                specialSamples(f.compiled).forEach((p) => {
                    if (!p) return;
                    bx0 = Math.min(bx0, p.x); bx1 = Math.max(bx1, p.x);
                    by0 = Math.min(by0, p.y); by1 = Math.max(by1, p.y);
                });
            }
        });
        let ny0, ny1, nx0 = x0, nx1 = x1;
        if (ys.length) {
            ys.sort((a, b) => a - b);
            ny0 = ys[Math.floor(ys.length * 0.04)];
            ny1 = ys[Math.ceil(ys.length * 0.96) - 1];
        }
        if (hasSpecial && Number.isFinite(bx0)) {
            nx0 = bx0; nx1 = bx1;
            ny0 = ny0 === undefined ? by0 : Math.min(ny0, by0);
            ny1 = ny1 === undefined ? by1 : Math.max(ny1, by1);
        }
        if (ny0 === undefined) { presetStandard(); return; }
        if (!(ny1 - ny0 > 1e-9)) { ny0 -= 1; ny1 += 1; }
        if (!(nx1 - nx0 > 1e-9)) { nx0 -= 1; nx1 += 1; }
        const py = (ny1 - ny0) * 0.15, px = hasSpecial ? (nx1 - nx0) * 0.15 : 0;
        applyWindow(nx0 - px, nx1 + px, ny0 - py, ny1 + py);
    }

    /* ======================================================================
       Settings popover (Window / Analysis / Table) — frosted glass overlay
       ====================================================================== */
    function buildPanel() {
        const wrap = document.getElementById('graph-canvas-wrap');
        if (!wrap || panelEl) return;
        panelEl = document.createElement('div');
        panelEl.className = 'graph-settings-panel';
        panelEl.id = 'graph-settings-panel';
        panelEl.hidden = true;
        panelEl.innerHTML = `
            <div class="gsp-tabs">
                <button type="button" data-tab="window" class="active">${t('graphTabWindow', 'Window')}</button>
                <button type="button" data-tab="analysis">${t('graphTabAnalysis', 'Analysis')}</button>
                <button type="button" data-tab="table">${t('graphTabTable', 'Table')}</button>
                <button type="button" class="gsp-close" data-act="close" aria-label="close">✕</button>
            </div>
            <div class="gsp-pane" data-pane="window">
                <div class="gsp-grid">
                    <label>Xmin<input data-win="x0" inputmode="text" autocomplete="off"></label>
                    <label>Xmax<input data-win="x1" inputmode="text" autocomplete="off"></label>
                    <label>Ymin<input data-win="y0" inputmode="text" autocomplete="off"></label>
                    <label>Ymax<input data-win="y1" inputmode="text" autocomplete="off"></label>
                </div>
                <div class="gsp-row">
                    <button type="button" data-act="std">${t('graphPresetStd', 'Standard')}</button>
                    <button type="button" data-act="trig">${t('graphPresetTrig', 'Trig')}</button>
                    <button type="button" data-act="fit">${t('graphPresetFit', 'Zoom Fit')}</button>
                    <button type="button" data-act="square">${t('graphPresetSquare', '1:1')}</button>
                </div>
                <div class="gsp-hint">${t('graphWinHint', 'Zoom: Wheel / Pinch · Shift = X · Alt = Y · supports pi')}</div>
            </div>
            <div class="gsp-pane" data-pane="analysis" hidden>
                <label class="gsp-check"><input type="checkbox" data-opt="keyPoints"> <span>${t('graphOptKeyPoints', 'Auto-mark & snap key points')}</span></label>
                <label class="gsp-check"><input type="checkbox" data-opt="tangent"> <span>${t('graphOptTangent', 'Tangent line & slope dy/dx')}</span></label>
                <label class="gsp-check"><input type="checkbox" data-opt="integral"> <span>${t('graphOptIntegral', 'Definite integral shading')}</span></label>
                <div class="gsp-int">
                    <span>∫</span><input data-int="intA" inputmode="text" autocomplete="off"><span>→</span><input data-int="intB" inputmode="text" autocomplete="off">
                    <b class="gsp-int-val" id="graph-int-val"></b>
                </div>
            </div>
            <div class="gsp-pane" data-pane="table" hidden>
                <div class="gsp-row gsp-table-ctl">
                    <label><span>${t('graphTblStart', 'x start')}</span><input data-tbl="tableStart" inputmode="text" autocomplete="off"></label>
                    <label>Δx<input data-tbl="tableStep" inputmode="text" autocomplete="off"></label>
                </div>
                <div class="gsp-table-wrap"><table class="gsp-table" id="graph-table"></table></div>
            </div>`;
        wrap.appendChild(panelEl);

        panelEl.addEventListener('pointerdown', (e) => e.stopPropagation());
        panelEl.addEventListener('click', (e) => {
            const tabBtn = e.target.closest('[data-tab]');
            if (tabBtn) { setTab(tabBtn.dataset.tab); return; }
            const act = e.target.closest('[data-act]')?.dataset.act;
            if (act === 'close') closePanel();
            else if (act === 'std') presetStandard();
            else if (act === 'trig') presetTrig();
            else if (act === 'fit') fitView();
            else if (act === 'square') squareView();
            if (act) { panelSig = ''; syncPanel(true); }
        });
        panelEl.addEventListener('change', (e) => {
            const t = e.target;
            if (t.dataset.win) {
                const g = (k) => parseNumInput(panelEl.querySelector(`[data-win="${k}"]`).value);
                applyWindow(g('x0'), g('x1'), g('y0'), g('y1'));
                panelSig = '';
                syncPanel(true);
            } else if (t.dataset.opt) {
                settings[t.dataset.opt] = t.checked;
                saveSettings();
                tracePoint = null;
                updateTraceReadout();
                scheduleDraw();
            } else if (t.dataset.int || t.dataset.tbl) {
                const k = t.dataset.int || t.dataset.tbl;
                const v = parseNumInput(t.value);
                if (Number.isFinite(v) && !(k === 'tableStep' && v === 0)) settings[k] = v;
                saveSettings();
                panelSig = '';
                syncPanel(true);
                scheduleDraw();
            }
        });
        panelEl.addEventListener('keydown', (e) => {
            e.stopPropagation();
            if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.target.blur();
        });
    }

    function setTab(tab) {
        panelTab = tab;
        panelEl.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
        panelEl.querySelectorAll('[data-pane]').forEach((p) => { p.hidden = p.dataset.pane !== tab; });
        panelSig = '';
        syncPanel(true);
    }

    function openPanel() { buildPanel(); if (!panelEl) return; panelEl.hidden = false; panelSig = ''; setTab(panelTab); }
    function closePanel() { if (panelEl) panelEl.hidden = true; document.getElementById('btn-graph-settings')?.classList.remove('on'); }
    function togglePanel() {
        buildPanel();
        if (!panelEl) return;
        if (panelEl.hidden) { openPanel(); document.getElementById('btn-graph-settings')?.classList.add('on'); }
        else closePanel();
    }

    function fmtNum(v) {
        if (!Number.isFinite(v)) return '';
        return String(parseFloat(v.toPrecision(7)));
    }

    function syncPanel(force) {
        if (!panelEl || panelEl.hidden || !canvas) return;
        const { w, h } = getCanvasSize();
        const act = functions.find((f) => f.id === activeFnId);
        const sig = [panelTab, view.cx, view.cy, view.sx, view.sy, activeFnId, act && act.expr, angleDeg,
            settings.intA, settings.intB, settings.tableStart, settings.tableStep, JSON.stringify(params)].join('|');
        if (!force && sig === panelSig) return;
        panelSig = sig;
        const focused = document.activeElement;
        const setVal = (el, v) => { if (el && el !== focused) el.value = v; };

        if (panelTab === 'window') {
            const vals = { x0: screenToWorldX(0, w), x1: screenToWorldX(w, w), y0: screenToWorldY(h, h), y1: screenToWorldY(0, h) };
            Object.keys(vals).forEach((k) => setVal(panelEl.querySelector(`[data-win="${k}"]`), fmtNum(vals[k])));
        } else if (panelTab === 'analysis') {
            panelEl.querySelectorAll('[data-opt]').forEach((c) => { c.checked = !!settings[c.dataset.opt]; });
            setVal(panelEl.querySelector('[data-int="intA"]'), fmtNum(settings.intA));
            setVal(panelEl.querySelector('[data-int="intB"]'), fmtNum(settings.intB));
            const out = document.getElementById('graph-int-val');
            if (out) {
                if (act && isPlain(act.compiled)) {
                    const v = integrate(act.compiled, settings.intA, settings.intB);
                    out.textContent = Number.isFinite(v) ? '= ' + formatExactMath(v) + (Math.abs(v - Math.round(v)) > 1e-5 ? ' ≈ ' + fmtNum(v) : '') : '= —';
                } else out.textContent = '';
            }
        } else if (panelTab === 'table') {
            setVal(panelEl.querySelector('[data-tbl="tableStart"]'), fmtNum(settings.tableStart));
            setVal(panelEl.querySelector('[data-tbl="tableStep"]'), fmtNum(settings.tableStep));
            const tbl = document.getElementById('graph-table');
            if (!tbl) return;
            if (!act || !isPlain(act.compiled)) {
                tbl.innerHTML = `<tr><td class="gsp-muted">${t('graphTblPlainOnly', 'Only supports y = f(x) functions')}</td></tr>`;
                return;
            }
            let rows = '<tr><th>x</th><th>f(x)</th></tr>';
            for (let i = 0; i < 12; i++) {
                const x = settings.tableStart + settings.tableStep * i;
                const y = safeEval(act.compiled, x);
                rows += `<tr><td>${fmtNum(x)}</td><td style="color:${act.color}">${Number.isFinite(y) ? fmtNum(y) : '—'}</td></tr>`;
            }
            tbl.innerHTML = rows;
        }
    }

    /* ======================================================================
       Init & Lifecycle
       ====================================================================== */
    /* ======================================================================
       Dedicated Graphing Keyboard (123 | f(x) | abc)
       ====================================================================== */
    let graphKbTab = '123';

    function renderGraphKeyboard() {
        const wrap = document.getElementById('graph-keyboard-wrap');
        if (!wrap) return;

        const TABS = [
            { id: '123', label: '123' },
            { id: 'fx', label: 'f(x)' },
            { id: 'abc', label: 'abc' }
        ];

        const KEYS_123 = [
            { t: 'x', cls: 'sci', fn: () => handleCalculatorKey('inputVarX') },
            { t: 'y', cls: 'sci', fn: () => handleCalculatorKey('inputVarY') },
            { t: 'x²', cls: 'sci', fn: () => handleCalculatorKey('inputPower', '2') },
            { t: 'xʸ', cls: 'sci', fn: () => handleCalculatorKey('inputOperator', '^') },
            { t: '(', cls: 'sci', fn: () => handleCalculatorKey('inputParenthesis', '(') },
            { t: ')', cls: 'sci', fn: () => handleCalculatorKey('inputParenthesis', ')') },
            { t: '7', fn: () => handleCalculatorKey('inputNum', '7') },
            { t: '8', fn: () => handleCalculatorKey('inputNum', '8') },
            { t: '9', fn: () => handleCalculatorKey('inputNum', '9') },
            { t: '÷', cls: 'operator', fn: () => handleCalculatorKey('inputOperator', '÷') },
            { t: '√', cls: 'sci', fn: () => handleCalculatorKey('inputFunction', 'sqrt(') },
            { t: 'C', cls: 'cyan', fn: () => handleCalculatorKey('clearAll') },
            { t: '4', fn: () => handleCalculatorKey('inputNum', '4') },
            { t: '5', fn: () => handleCalculatorKey('inputNum', '5') },
            { t: '6', fn: () => handleCalculatorKey('inputNum', '6') },
            { t: '×', cls: 'operator', fn: () => handleCalculatorKey('inputOperator', '×') },
            { t: 'π', cls: 'sci', fn: () => handleCalculatorKey('inputConstant', 'π') },
            { t: '⌫', cls: 'red-back', fn: () => handleCalculatorKey('backspace') },
            { t: '1', fn: () => handleCalculatorKey('inputNum', '1') },
            { t: '2', fn: () => handleCalculatorKey('inputNum', '2') },
            { t: '3', fn: () => handleCalculatorKey('inputNum', '3') },
            { t: '−', cls: 'operator', fn: () => handleCalculatorKey('inputOperator', '-') },
            { t: '|x|', cls: 'sci', fn: () => handleCalculatorKey('inputFunction', 'abs(') },
            { t: 'e', cls: 'sci', fn: () => handleCalculatorKey('inputConstant', 'e') },
            { t: '0', fn: () => handleCalculatorKey('inputNum', '0') },
            { t: '.', fn: () => handleCalculatorKey('inputNum', '.') },
            { t: '=', cls: 'equal', fn: () => insertRawGraphText('=') },
            { t: '+', cls: 'operator', fn: () => handleCalculatorKey('inputOperator', '+') },
            { t: '<', cls: 'operator', fn: () => insertRawGraphText('<') },
            { t: '>', cls: 'operator', fn: () => insertRawGraphText('>') }
        ];

        const KEYS_FX = [
            { t: 'sin', cls: 'sci', fn: () => handleCalculatorKey('inputFunction', 'sin(') },
            { t: 'cos', cls: 'sci', fn: () => handleCalculatorKey('inputFunction', 'cos(') },
            { t: 'tan', cls: 'sci', fn: () => handleCalculatorKey('inputFunction', 'tan(') },
            { t: 'asin', cls: 'sci', fn: () => handleCalculatorKey('inputFunction', 'asin(') },
            { t: 'acos', cls: 'sci', fn: () => handleCalculatorKey('inputFunction', 'acos(') },
            { t: 'atan', cls: 'sci', fn: () => handleCalculatorKey('inputFunction', 'atan(') },
            { t: 'ln', cls: 'sci', fn: () => handleCalculatorKey('inputFunction', 'ln(') },
            { t: 'log', cls: 'sci', fn: () => handleCalculatorKey('inputFunction', 'log(') },
            { t: 'logₙ', cls: 'sci', fn: () => handleCalculatorKey('inputLogBase') },
            { t: 'eˣ', cls: 'sci', fn: () => handleCalculatorKey('inputFunction', 'exp(') },
            { t: '|x|', cls: 'sci', fn: () => handleCalculatorKey('inputFunction', 'abs(') },
            { t: '√', cls: 'sci', fn: () => handleCalculatorKey('inputFunction', 'sqrt(') },
            { t: 'θ', cls: 'sci', fn: () => insertRawGraphText('θ') },
            { t: 't', cls: 'sci', fn: () => insertRawGraphText('t') },
            { t: 'r=', cls: 'sci', fn: () => insertRawGraphText('r=') },
            { t: ',', cls: 'sci', fn: () => insertRawGraphText(',') },
            { t: '<', cls: 'operator', fn: () => insertRawGraphText('<') },
            { t: '>', cls: 'operator', fn: () => insertRawGraphText('>') },
            { t: '≤', cls: 'operator', fn: () => insertRawGraphText('≤') },
            { t: '≥', cls: 'operator', fn: () => insertRawGraphText('≥') },
            { t: 'π', cls: 'sci', fn: () => handleCalculatorKey('inputConstant', 'π') },
            { t: 'e', cls: 'sci', fn: () => handleCalculatorKey('inputConstant', 'e') },
            { t: 'C', cls: 'cyan', fn: () => handleCalculatorKey('clearAll') },
            { t: '⌫', cls: 'red-back', fn: () => handleCalculatorKey('backspace') }
        ];

        const KEYS_ABC_ROWS = [
            'qwertyuiop'.split('').map((ch) => ({ t: ch, fn: () => insertRawGraphText(ch) })),
            'asdfghjkl'.split('').map((ch) => ({ t: ch, fn: () => insertRawGraphText(ch) })),
            'zxcvbnm'.split('').map((ch) => ({ t: ch, fn: () => insertRawGraphText(ch) })).concat([
                { t: 'C', cls: 'cyan', fn: () => handleCalculatorKey('clearAll') },
                { t: '⌫', cls: 'red-back', fn: () => handleCalculatorKey('backspace') }
            ])
        ];

        function insertRawGraphText(text) {
            const listEl = document.getElementById('graph-fn-list');
            if (!focusedInput || !document.body.contains(focusedInput)) {
                const activeRow = listEl && (listEl.querySelector('.graph-fn-row.active .graph-fn-input') || listEl.querySelector('.graph-fn-input'));
                if (activeRow) {
                    activeRow.focus();
                    focusedInput = activeRow;
                }
            }
            if (focusedInput) {
                insertAtCursor(focusedInput, text);
                focusedInput.focus();
            }
        }

        const isAbc = graphKbTab === 'abc';
        const keys = graphKbTab === '123' ? KEYS_123 : KEYS_FX;
        const cols = isAbc ? 10 : 6;
        const rows = isAbc ? 3 : Math.ceil(keys.length / cols);

        let tabBar = wrap.querySelector('.graph-kb-tabs');
        const activeIdx = Math.max(0, TABS.findIndex((tb) => tb.id === graphKbTab));
        if (!tabBar) {
            tabBar = document.createElement('div');
            tabBar.className = 'graph-kb-tabs';
            const slider = document.createElement('div');
            slider.className = 'graph-kb-slider is-liquid-lens';
            tabBar.appendChild(slider);

            const hiLayer = document.createElement('div');
            hiLayer.className = 'graph-kb-tabs-highlight';
            hiLayer.setAttribute('aria-hidden', 'true');

            TABS.forEach((tb) => {
                const b = document.createElement('button');
                b.type = 'button';
                b.dataset.tabId = tb.id;
                b.className = 'graph-kb-tab' + (graphKbTab === tb.id ? ' active' : '');
                b.textContent = tb.label;
                b.addEventListener('mousedown', (e) => e.preventDefault());
                b.addEventListener('click', (e) => {
                    if (tabBar.dataset.suppressClick && e.isTrusted) {
                        e.preventDefault();
                        return;
                    }
                    if (graphKbTab === tb.id) return;
                    graphKbTab = tb.id;
                    renderGraphKeyboard();
                });
                tabBar.appendChild(b);

                const hi = document.createElement('span');
                hi.className = 'graph-kb-tab-hi';
                hi.textContent = tb.label;
                hiLayer.appendChild(hi);
            });
            tabBar.appendChild(hiLayer);

            let dragging = false;
            let didDrag = false;
            let startX = 0;
            let lastX = 0;
            let startOffset = 0;
            let slotW = 0;
            let maxOffset = 0;
            let settleTimer = 0;

            const triggerLensPop = (ms) => {
                clearTimeout(settleTimer);
                slider.classList.add('is-pressing', 'is-liquid-lens');
                if (window.LiquidGlass && typeof window.LiquidGlass.refresh === 'function') {
                    window.LiquidGlass.refresh();
                }
                settleTimer = setTimeout(() => {
                    slider.classList.remove('is-dragging', 'is-morphing');
                    slider.style.removeProperty('--lg-sx');
                    slider.style.removeProperty('--lg-sy');
                    slider.style.removeProperty('--lg-sheen-x');
                }, ms);
            };
            tabBar._triggerLensPop = triggerLensPop;

            const onPointerMove = (e) => {
                if (!dragging) return;
                const dx = e.clientX - startX;
                if (Math.abs(dx) > 4) didDrag = true;
                if (!didDrag) return;
                slider.classList.remove('is-pressing');
                slider.classList.add('is-dragging', 'is-liquid-lens');
                tabBar.classList.add('is-dragging');
                const nextX = Math.max(0, Math.min(maxOffset, startOffset + dx));
                const moveDelta = e.clientX - lastX;
                const vel = Math.min(0.20, Math.abs(moveDelta) * 0.014);
                const sx = 1 + vel;
                const sy = Math.max(0.84, 1 / sx);
                lastX = e.clientX;
                slider.style.setProperty('--lg-sx', sx.toFixed(3));
                slider.style.setProperty('--lg-sy', sy.toFixed(3));
                if (Math.abs(moveDelta) > 0.5) {
                    slider.style.setProperty('--lg-rim-angle', moveDelta > 0 ? '90deg' : '270deg');
                    slider.style.setProperty('--lg-sheen-x', moveDelta > 0 ? '76%' : '24%');
                }
                tabBar.style.setProperty('--gkb-drag-x', `${nextX.toFixed(1)}px`);
                tabBar.style.setProperty('--gkb-drag-clip-left', `${(4 + nextX).toFixed(1)}px`);
                tabBar.style.setProperty('--gkb-drag-clip-right', `${(4 + Math.max(0, maxOffset - nextX)).toFixed(1)}px`);
            };

            const onPointerUp = (e) => {
                if (!dragging) return;
                dragging = false;
                window.removeEventListener('pointermove', onPointerMove);
                window.removeEventListener('pointerup', onPointerUp);
                window.removeEventListener('pointercancel', onPointerUp);

                slider.classList.remove('is-dragging', 'is-pressing');
                tabBar.classList.remove('is-dragging');
                slider.style.removeProperty('--lg-sx');
                slider.style.removeProperty('--lg-sy');
                slider.style.removeProperty('--lg-rim-angle');
                slider.style.removeProperty('--lg-sheen-x');
                tabBar.style.removeProperty('--gkb-drag-clip-left');
                tabBar.style.removeProperty('--gkb-drag-clip-right');

                if (didDrag && slotW > 0) {
                    const curX = Math.max(0, Math.min(maxOffset, startOffset + (e.clientX - startX)));
                    const targetIdx = Math.max(0, Math.min(TABS.length - 1, Math.round(curX / slotW)));
                    tabBar.style.removeProperty('--gkb-drag-x');
                    tabBar.dataset.suppressClick = '1';
                    setTimeout(() => { delete tabBar.dataset.suppressClick; }, 60);
                    const nextId = TABS[targetIdx].id;
                    if (nextId !== graphKbTab) {
                        graphKbTab = nextId;
                        renderGraphKeyboard();
                    }
                } else {
                    tabBar.style.removeProperty('--gkb-drag-x');
                }
                triggerLensPop(520);
            };

            tabBar.addEventListener('pointerdown', (e) => {
                if (e.button && e.button !== 0) return;
                const barRect = tabBar.getBoundingClientRect();
                const innerW = Math.max(0, barRect.width - 8);
                slotW = innerW / TABS.length;
                maxOffset = Math.max(0, innerW - slotW);
                const curIdx = Math.max(0, TABS.findIndex((tb) => tb.id === graphKbTab));
                startOffset = curIdx * slotW;
                startX = e.clientX;
                lastX = e.clientX;
                dragging = true;
                didDrag = false;
                clearTimeout(settleTimer);
                slider.classList.add('is-pressing', 'is-liquid-lens');
                if (window.LiquidGlass && typeof window.LiquidGlass.refresh === 'function') {
                    window.LiquidGlass.refresh();
                }
                window.addEventListener('pointermove', onPointerMove);
                window.addEventListener('pointerup', onPointerUp);
                window.addEventListener('pointercancel', onPointerUp);
            });

            wrap.appendChild(tabBar);
        } else {
            tabBar.querySelectorAll('.graph-kb-tab').forEach((b) => {
                b.classList.toggle('active', b.dataset.tabId === graphKbTab);
            });
            const slider = tabBar.querySelector('.graph-kb-slider');
            if (slider) {
                slider.classList.remove('is-morphing');
                void slider.offsetWidth;
                slider.classList.add('is-morphing');
            }
            if (typeof tabBar._triggerLensPop === 'function') {
                tabBar._triggerLensPop(660);
            }
        }
        tabBar.style.setProperty('--gkb-tab-idx', activeIdx);

        const oldGrid = wrap.querySelector('.graph-kb-grid');
        if (oldGrid) oldGrid.remove();

        const grid = document.createElement('div');
        grid.className = 'graph-kb-grid' + (isAbc ? ' is-qwerty' : '');
        grid.style.setProperty('--gkb-cols', cols);
        grid.style.setProperty('--gkb-rows', rows);

        const makeKeyBtn = (k) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            const lenCls = k.t.length >= 3 ? ' gkb-multi' : (k.t.length === 2 ? ' gkb-duo' : '');
            btn.className = 'key graph-kb-key' + (k.cls ? ' ' + k.cls : '') + lenCls;
            btn.innerHTML = `<span class="key-text">${k.t}</span>`;
            btn.addEventListener('mousedown', (e) => e.preventDefault());
            btn.addEventListener('click', () => k.fn());
            return btn;
        };

        if (isAbc) {
            KEYS_ABC_ROWS.forEach((rowKeys) => {
                const rowEl = document.createElement('div');
                rowEl.className = 'graph-kb-row';
                rowKeys.forEach((k) => rowEl.appendChild(makeKeyBtn(k)));
                grid.appendChild(rowEl);
            });
        } else {
            keys.forEach((k) => grid.appendChild(makeKeyBtn(k)));
        }
        wrap.appendChild(grid);
        if (window.LiquidGlass && typeof window.LiquidGlass.refresh === 'function') {
            window.LiquidGlass.refresh();
        }
    }

    function init() {
        canvas = document.getElementById('graph-canvas');
        if (!canvas) return;
        ctx = canvas.getContext('2d');

        compileAllFunctions();
        renderFunctionList();
        renderGraphKeyboard();
        bindCanvasInteractions();

        buildPanel();
        const settingsBtn = document.getElementById('btn-graph-settings');
        if (settingsBtn) {
            settingsBtn.title = t('graphSettingsTitle', 'Window / Analysis / Table');
            settingsBtn.addEventListener('click', togglePanel);
        }
        // Redraw when the shared RAD/DEG tag changes (driven by script.js trig mode)
        document.querySelectorAll('.graph-angle-tag').forEach((tag) => {
            new MutationObserver(() => { analysisCache.clear(); panelSig = ''; scheduleDraw(); })
                .observe(tag, { childList: true, characterData: true, subtree: true });
            tag.addEventListener('click', () => setTimeout(() => { analysisCache.clear(); scheduleDraw(); }, 0));
        });
        document.getElementById('btn-graph-add-fn')?.addEventListener('click', () => addFunction(''));
        document.getElementById('btn-graph-reset')?.addEventListener('click', resetView);
        document.getElementById('btn-graph-zoom-in')?.addEventListener('click', () => {
            if (!canvas) return;
            const dpr = Math.min(window.devicePixelRatio || 1, 3);
            zoomAt((canvas.width / dpr) / 2, (canvas.height / dpr) / 2, 1.3, 1.3);
            scheduleDraw();
        });
        document.getElementById('btn-graph-zoom-out')?.addEventListener('click', () => {
            if (!canvas) return;
            const dpr = Math.min(window.devicePixelRatio || 1, 3);
            zoomAt((canvas.width / dpr) / 2, (canvas.height / dpr) / 2, 1 / 1.3, 1 / 1.3);
            scheduleDraw();
        });

        // Clear focusedInput if user taps outside graph function list & keyboard
        document.addEventListener('pointerdown', (e) => {
            if (!focusedInput) return;
            if (!e.target.closest('#graph-fn-list') && !e.target.closest('#main-keyboard') && !e.target.closest('#graph-keyboard-wrap')) {
                focusedInput = null;
            }
        });

        if (typeof ResizeObserver !== 'undefined' && canvas.parentElement) {
            resizeObserver = new ResizeObserver(() => {
                requestAnimationFrame(() => resizeCanvas());
            });
            resizeObserver.observe(canvas.parentElement);
        }

        window.addEventListener('bCalc:modeChanged', (e) => {
            if (e.detail && e.detail.mode === 'research') {
                requestAnimationFrame(() => resizeCanvas());
            } else {
                focusedInput = null;
                closePanel();
            }
        });

        // Redraw on theme change
        const observer = new MutationObserver(() => {
            if (document.body.dataset.bcalcMode === 'research') {
                scheduleDraw();
            }
        });
        observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });

        resizeCanvas();
    }

    window.GraphCalc = {
        init,
        resize: resizeCanvas,
        redraw: scheduleDraw,
        resetView,
        fitView,
        applyWindow,
        plotExpression,
        hasFocusedInput: () => !!(focusedInput && document.body.contains(focusedInput)),
        handleCalculatorKey
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
