    /* ─── DOM 元素快取中心 (避免高頻重複查詢 DOM) ─── */
    const DOM = {
        resultScreen: null,
        formulaScreen: null,
        convertedScreen: null,
        resultScaler: null,
        formulaScaler: null,
        convertedScaler: null,
        resultWrapper: null,
        formulaWrapper: null,
        convertedWrapper: null,
        headerArea: null,
        topCapsule: null,
        phoneContainer: null,
        init() {
            this.resultScreen = document.getElementById('result-screen');
            this.formulaScreen = document.getElementById('formula-screen');
            this.convertedScreen = document.getElementById('converted-screen');
            this.resultScaler = document.getElementById('result-scaler');
            this.formulaScaler = document.getElementById('formula-scaler');
            this.convertedScaler = document.getElementById('converted-scaler');
            this.resultWrapper = document.getElementById('result-wrapper');
            this.formulaWrapper = document.getElementById('formula-wrapper');
            this.convertedWrapper = document.getElementById('converted-wrapper');
            this.headerArea = document.getElementById('header-area');
            this.topCapsule = document.getElementById('top-capsule');
            this.phoneContainer = document.querySelector('.phone-container');
        }
    };

    /* ─── 效能優化：快取容器寬度，避免每次縮設強制 reflow ─── */
    let cachedWidths = {};
    function updateCachedWidths() {
        if (!DOM.resultWrapper) DOM.init();
        if (DOM.resultWrapper) cachedWidths['resultWrapper'] = DOM.resultWrapper.clientWidth;
        if (DOM.formulaWrapper) cachedWidths['formulaWrapper'] = DOM.formulaWrapper.clientWidth;
        if (DOM.convertedWrapper) cachedWidths['convertedWrapper'] = DOM.convertedWrapper.clientWidth;
    }

    function isScreenTooSmall() {
        const w = window.innerWidth;
        const h = window.visualViewport ? window.visualViewport.height : window.innerHeight;
        return (w < 340 || h < 340);
    }

    function checkSmallScreenThreshold() {
        const isTooSmall = isScreenTooSmall();
        ['btn-open-keyboard', 'btn-open-style', 'btn-open-excel-settings', 'btn-open-tax', 'btn-open-rates', 'btn-open-ai-scan-settings'].forEach(id => {
            const el = document.getElementById(id);
            if (el) {
                if (isTooSmall) {
                    el.classList.add('disabled-row');
                } else {
                    el.classList.remove('disabled-row');
                }
            }
        });
    }

    function guardSubMenuOpen(callback) {
        return function(e) {
            const target = e ? (e.currentTarget || e.target) : null;
            if (isScreenTooSmall() || (target && target.classList && target.classList.contains('disabled-row'))) {
                triggerVibration(true);
                showToastMsg(I18N[currentLang].toastScreenTooSmall || "目前視窗太小 請切換成全螢幕");
                return;
            }
            if (typeof callback === 'function') callback(e);
        };
    }

    function handleWindowResize() {
        // 優先使用 window.visualViewport.height 獲取真實高度
        const actualHeight = window.visualViewport ? window.visualViewport.height : window.innerHeight;
        document.documentElement.style.setProperty('--true-height', `${actualHeight}px`);

        updateCachedWidths();
        checkSmallScreenThreshold();

        fitCurrencyLabels();
        // 螢幕方向改變時，即時同步當前模式之鍵盤佈局與網格
        syncKeyboardState();
        if (typeof updateGridCols === 'function') updateGridCols();
        if (typeof renderMainKeyboard === 'function') renderMainKeyboard();
        if (document.getElementById('keyboard-settings-menu')?.classList.contains('show')) {
            if (typeof renderCustomKeyboard === 'function') renderCustomKeyboard();
        }

        // 延遲約 100ms 確保系統轉場動畫完成後再進行重算與文字縮放
        setTimeout(() => {
            updateDisplay();
            autoScaleText('resultScaler', 'resultWrapper');
            autoScaleText('formulaScaler', 'formulaWrapper');
            autoScaleText('convertedScaler', 'convertedWrapper');
            updateGliders();
            fitCurrencyLabels();
        }, 100);
    }
    window.addEventListener('resize', handleWindowResize);
    window.addEventListener('orientationchange', handleWindowResize);
    window.addEventListener('load', () => {
        handleWindowResize();
        checkSmallScreenThreshold();
    });
    if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(() => fitCurrencyLabels());
    }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            DOM.init();
            handleWindowResize();
            checkSmallScreenThreshold();
        });
    } else {
        DOM.init();
        handleWindowResize();
        checkSmallScreenThreshold();
    }

    /* 持久化 Keys 定義 */
    const KEY_HISTORY = 'bCalc_history';
    const KEY_RATES = 'bCalc_rates';
    const KEY_RATES_TIME = 'bCalc_rates_time';
    const KEY_RATES_SOURCE = 'bCalc_rates_source';
    const KEY_TAX_RATES = 'bCalc_tax_rates';
    const KEY_THEME_COLOR = 'bCalc_theme_color';
    const KEY_LIGHT_MODE = 'bCalc_light_mode';
    const KEY_DECIMALS = 'bCalc_decimals';
    const KEY_HAPTIC = 'bCalc_haptic';
    const KEY_PERCENT_MODE = 'bCalc_percent_mode';
    const KEY_CURRENCY_FROM = 'bCalc_curr_from';
    const KEY_CURRENCY_TO = 'bCalc_curr_to';
    const KEY_TAX_EXCLUDED = 'bCalc_tax_excluded';
    const KEY_FONT_STYLE = 'bCalc_font_style';
    const KEY_LANG = 'bCalc_lang';
    const KEY_KEYBOARD_LAYOUT = 'bCalc_keyboard_layout';
    const KEY_CATEGORY_BUBBLE = 'bCalc_category_bubble';
    const KEY_LARGE_NUMBER_FORMAT = 'bCalc_large_number_format';
    const KEY_EXCEL_SETTINGS = 'bCalc_excel_settings';
    const KEY_TRIG_MODE = 'bCalc_trig_mode';
    const KEY_MEMORY = 'bCalc_memory';
    const KEY_AI_SCAN_ENABLED = 'bCalc_ai_scan_enabled';

    function applyAiScanVisibility(enabled) {
        const isEnabled = enabled !== false;
        const btn = document.getElementById('btn-ai-scan');
        if (btn) btn.classList.toggle('ai-scan-hidden', !isEnabled);
        const toggle = document.getElementById('ai-scan-toggle');
        if (toggle) toggle.checked = isEnabled;
    }

    function convertHistoryAmount(val, fromCode, toCode) {
        const num = typeof val === 'number' ? val : parseFloat(String(val).replace(/,/g, '')) || 0;
        if (!Number.isFinite(num)) return 0;
        const f = fromCode || currentFrom || 'TWD';
        const t = toCode || currentTo || 'TWD';
        if (f === t) return num;
        const rFrom = rates[f] || 1;
        const rTo = rates[t] || 1;
        return (num / rFrom) * rTo;
    }

    function trimHistory(limit = 500) {
        while (calcHistory.length > limit) {
            let removeIdx = -1;
            for (let i = calcHistory.length - 1; i >= 0; i--) {
                if ((calcHistory[i].category || 'business') === 'business') {
                    removeIdx = i;
                    break;
                }
            }
            if (removeIdx !== -1) calcHistory.splice(removeIdx, 1);
            else calcHistory.pop();
        }
    }

    const DEFAULT_EXCEL_CONFIG = {
        dateRange: 'all',          // 'all' | 'today' | '7days' | '30days'
        categories: ['food', 'shopping', 'transport', 'other'],
        includeTax: true,
        includeForeign: true,
        includeConverted: true,
        summaryBlock: true,
        flattenSubItems: true,
        splitByDate: false,        // 是否按照日期每天分檔案
        saveLocation: 'downloads', // 'downloads' | 'custom'
        customDirName: '',         // 使用者自選資料夾的名稱
        filePrefix: 'BusinessCalc',
        sheetName: '記帳明細'
    };

    let excelExportConfig = { ...DEFAULT_EXCEL_CONFIG };
    try {
        const savedExcelConf = localStorage.getItem(KEY_EXCEL_SETTINGS);
        if (savedExcelConf) {
            excelExportConfig = { ...DEFAULT_EXCEL_CONFIG, ...JSON.parse(savedExcelConf) };
        }
    } catch (e) {
        excelExportConfig = { ...DEFAULT_EXCEL_CONFIG };
    }

    let isCategoryBubbleEnabled = localStorage.getItem(KEY_CATEGORY_BUBBLE) !== 'false';
    let largeNumberFormat = localStorage.getItem(KEY_LARGE_NUMBER_FORMAT) || 'full';
    let percentMode = localStorage.getItem(KEY_PERCENT_MODE) || 'commercial';
    let cursorPos = null; // null represents insertion point at end of expression

    const ICONS = {
        backspace: `<svg viewBox="0 0 24 24"><path d="M22 3H7c-.69 0-1.23.35-1.59.88L0 12l5.41 8.11c.36.53.9.89 1.59.89h15c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-3 12.59L17.59 17 14 13.41 10.41 17 9 15.59 12.59 12 9 8.41 10.41 7 14 10.59 17.59 7 19 8.41 15.41 12 19 15.59z"/></svg>`,
        plus_minus: `<svg viewBox="0 0 24 24"><path d="M19 11h-6V5h-2v6H5v2h6v6h2v-6h6v-2zM5 19h14v2H5v-2z"/></svg>`,
        sqrt: `<svg viewBox="0 0 24 24"><path d="M4 13l3.5 7L13 4h7v2h-5.5L10 19l-4.5-9H2v-2h2z"/></svg>`,
        copy: `<svg viewBox="0 0 24 24"><path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/></svg>`
    };

    const KEY_DEFINITIONS = {
        // 核心運算鍵
        'clear': { label: 'C', action: 'clearAll', type: 'cyan', category: 'util', name: 'Clear' },
        'backspace': { icon: 'backspace', action: 'backspace', type: 'red-back', category: 'util', name: 'Backspace' },
        'percent': { label: '%', action: 'inputOperator', param: '%', type: 'cyan', category: 'biz', name: 'Percent' },
        'divide': { label: '÷', action: 'inputOperator', param: '÷', type: 'operator', category: 'math', name: 'Divide' },
        
        'num_7': { label: '7', action: 'inputNum', param: '7', type: '', category: 'util', name: '7' },
        'num_8': { label: '8', action: 'inputNum', param: '8', type: '', category: 'util', name: '8' },
        'num_9': { label: '9', action: 'inputNum', param: '9', type: '', category: 'util', name: '9' },
        'multiply': { label: '×', action: 'inputOperator', param: '×', type: 'operator', category: 'math', name: 'Multiply' },
        
        'num_4': { label: '4', action: 'inputNum', param: '4', type: '', category: 'util', name: '4' },
        'num_5': { label: '5', action: 'inputNum', param: '5', type: '', category: 'util', name: '5' },
        'num_6': { label: '6', action: 'inputNum', param: '6', type: '', category: 'util', name: '6' },
        'subtract': { label: '−', action: 'inputOperator', param: '-', type: 'operator', category: 'math', name: 'Subtract' },
        
        'num_1': { label: '1', action: 'inputNum', param: '1', type: '', category: 'util', name: '1' },
        'num_2': { label: '2', action: 'inputNum', param: '2', type: '', category: 'util', name: '2' },
        'num_3': { label: '3', action: 'inputNum', param: '3', type: '', category: 'util', name: '3' },
        'add': { label: '+', action: 'inputOperator', param: '+', type: 'operator', category: 'math', name: 'Add' },
        
        'paren': { label: '()', action: 'inputParenthesis', type: 'paren-key', category: 'math', name: 'Parenthesis' },
        'num_0': { label: '0', action: 'inputNum', param: '0', type: '', category: 'util', name: '0' },
        'dot': { label: '.', action: 'inputNum', param: '.', type: '', category: 'math', name: 'Dot' },
        'equal': { label: '=', action: 'evaluateExpr', type: 'equal', category: 'math', name: 'Equal' },

        // 商務與實用
        'double_zero': { label: '00', action: 'inputNum', param: '00', type: '', category: 'biz', name: '00' },
        'triple_zero': { label: '000', action: 'inputNum', param: '000', type: 'small-text', category: 'biz', name: '000' },
        'plus_minus': { icon: 'plus_minus', action: 'toggleSign', type: 'cyan', category: 'biz', name: '±' },
        'tax_plus': { customHTML: '<span class="key-text"><span>+TAX</span><span class="tax-arrow">▲</span></span>', action: 'applyTaxAdd', type: 'cyan', category: 'biz', name: '+TAX' },
        'tax_minus': { customHTML: '<span class="key-text"><span>-TAX</span><span class="tax-arrow">▼</span></span>', action: 'applyTaxSub', type: 'cyan', category: 'biz', name: '-TAX' },
        'discount': { label: '-%', action: 'applyDiscount', type: 'cyan', category: 'biz', name: '-%' },

        // 科學與數學
        'sqrt': { icon: 'sqrt', action: 'inputFunction', param: 'sqrt(', type: 'cyan', category: 'math', name: '√x' },
        'square': { customHTML: '<span class="key-text" style="font-size:42cqmin;">x²</span>', action: 'inputPower', param: '^2', type: 'cyan', category: 'math', name: 'x²' },
        'cube': { customHTML: '<span class="key-text" style="font-size:42cqmin;">x³</span>', action: 'inputPower', param: '^3', type: 'cyan', category: 'math', name: 'x³' },
        'power': { customHTML: '<span class="key-text" style="font-size:42cqmin;">xʸ</span>', action: 'inputOperator', param: '^', type: 'cyan', category: 'math', name: 'xʸ' },
        'reciprocal': { customHTML: '<span class="key-text" style="font-size:36cqmin;">1/x</span>', action: 'inputReciprocal', type: 'cyan', category: 'math', name: '1/x' },
        'abs': { customHTML: '<span class="key-text" style="font-size:40cqmin;">|x|</span>', action: 'inputFunction', param: 'abs(', type: 'cyan', category: 'math', name: '|x|' },
        'pi': { customHTML: '<span class="key-text" style="font-size:50cqmin;">π</span>', action: 'inputConstant', param: 'π', type: 'cyan', category: 'math', name: 'π' },
        'euler': { customHTML: '<span class="key-text" style="font-size:48cqmin;font-style:italic;">e</span>', action: 'inputConstant', param: 'e', type: 'cyan', category: 'math', name: 'e' },
        'factorial': { customHTML: '<span class="key-text" style="font-size:42cqmin;">x!</span>', action: 'inputOperator', param: '!', type: 'cyan', category: 'math', name: 'x!' },
        'sin': { customHTML: '<span class="key-text">sin</span>', action: 'inputFunction', param: 'sin(', type: 'cyan', category: 'math', name: 'sin' },
        'cos': { customHTML: '<span class="key-text">cos</span>', action: 'inputFunction', param: 'cos(', type: 'cyan', category: 'math', name: 'cos' },
        'tan': { customHTML: '<span class="key-text">tan</span>', action: 'inputFunction', param: 'tan(', type: 'cyan', category: 'math', name: 'tan' },
        'ln': { customHTML: '<span class="key-text">ln</span>', action: 'inputFunction', param: 'ln(', type: 'cyan', category: 'math', name: 'ln' },
        'log': { customHTML: '<span class="key-text">log</span>', action: 'inputFunction', param: 'log(', type: 'cyan', category: 'math', name: 'log' },
        'log_base': { customHTML: '<span class="key-text">log<span style="font-size:0.6em;position:relative;top:0.28em;">□</span></span>', action: 'inputLogBase', type: 'cyan', category: 'math', name: 'logₐ(b)' },

        // 記憶體
        'mem_clear': { label: 'MC', action: 'memoryClear', type: 'accent-mem small-text', category: 'mem', name: 'MC' },
        'mem_recall': { label: 'MR', action: 'memoryRecall', type: 'accent-mem small-text', category: 'mem', name: 'MR' },
        'mem_add': { label: 'M+', action: 'memoryAdd', type: 'accent-mem small-text', category: 'mem', name: 'M+' },
        'mem_sub': { label: 'M-', action: 'memorySub', type: 'accent-mem small-text', category: 'mem', name: 'M-' },
        'mem_store': { label: 'MS', action: 'memoryStore', type: 'accent-mem small-text', category: 'mem', name: 'MS' },

        // 輔助與自訂
        'ans': { label: 'ANS', action: 'inputAns', type: 'cyan small-text', category: 'util', name: 'ANS' },
        'rand': { label: 'RND', action: 'inputRand', type: 'cyan small-text', category: 'util', name: 'RAND' },
        'copy_key': { icon: 'copy', action: 'copyResult', type: 'accent-util', category: 'util', name: 'Copy' },
        'blank': { customHTML: '<span class="key-text" style="font-size:30cqmin;opacity:0.4;">⬚</span>', action: 'blank', type: 'blank', category: 'util', name: 'Blank' },

        // 旅遊模式專用鍵
        'travel_to_twd': { label: '→TWD', action: 'travelToTwd', type: 'cyan small-text', category: 'biz', name: '→TWD' },
        'travel_tip_10': { label: '+10%', action: 'travelTip10', type: 'cyan small-text', category: 'biz', name: '+10%' },
        'travel_split_n': { label: '÷N', action: 'travelSplitN', type: 'cyan small-text', category: 'biz', name: '÷N' },

        // 方程式研究模式專用鍵
        'var_x': { label: 'x', action: 'inputVarX', type: 'cyan', category: 'math', name: 'x' },
        'var_y': { label: 'y', action: 'inputVarY', type: 'cyan', category: 'math', name: 'y' }
    };

    const PRESET_DEFAULT_LAYOUTS = {
        '6x4': [
            'clear', 'backspace', 'percent', 'divide', 'multiply', 'subtract',
            'num_7', 'num_8', 'num_9', 'add', 'paren', 'sqrt',
            'num_4', 'num_5', 'num_6', 'double_zero', 'plus_minus', 'power',
            'num_1', 'num_2', 'num_3', 'num_0', 'dot', 'equal'
        ],
        '5x8': [
            'sin', 'cos', 'tan', 'ln', 'log',
            'square', 'power', 'sqrt', 'pi', 'euler',
            'cube', 'reciprocal', 'abs', 'factorial', 'log_base',
            'clear', 'backspace', 'percent', 'plus_minus', 'add',
            'num_7', 'num_8', 'num_9', 'var_x', 'subtract',
            'num_4', 'num_5', 'num_6', 'var_y', 'multiply',
            'num_1', 'num_2', 'num_3', 'paren', 'divide',
            'num_0', 'dot', 'double_zero', 'triple_zero', 'equal'
        ],
        '5x4': [
            'clear', 'backspace', 'percent', 'divide', 'multiply',
            'num_7', 'num_8', 'num_9', 'subtract', 'add',
            'num_4', 'num_5', 'num_6', 'paren', 'equal',
            'num_1', 'num_2', 'num_3', 'num_0', 'dot'
        ],
        '4x6': [
            'sin', 'cos', 'tan', 'power',
            'clear', 'backspace', 'percent', 'divide',
            'num_7', 'num_8', 'num_9', 'multiply',
            'num_4', 'num_5', 'num_6', 'subtract',
            'num_1', 'num_2', 'num_3', 'add',
            'paren', 'num_0', 'dot', 'equal'
        ],
        '4x5': [
            'clear', 'backspace', 'percent', 'divide',
            'num_7', 'num_8', 'num_9', 'multiply',
            'num_4', 'num_5', 'num_6', 'subtract',
            'num_1', 'num_2', 'num_3', 'add',
            'paren', 'num_0', 'dot', 'equal'
        ],
        '4x4': [
            'clear', 'backspace', 'divide', 'multiply',
            'num_7', 'num_8', 'num_9', 'subtract',
            'num_4', 'num_5', 'num_6', 'add',
            'num_1', 'num_2', 'num_3', 'equal'
        ],
        '3x4': [
            'num_7', 'num_8', 'num_9',
            'num_4', 'num_5', 'num_6',
            'num_1', 'num_2', 'num_3',
            'clear', 'num_0', 'equal'
        ]
    };

    const DEFAULT_KEYBOARD_LAYOUT = PRESET_DEFAULT_LAYOUTS['4x5'];

    const GRID_CONFIGS = {
        '6x4': { cols: 6, rows: 4, total: 24 },
        '5x8': { cols: 5, rows: 8, total: 40 },
        '5x4': { cols: 5, rows: 4, total: 20 },
        '4x6': { cols: 4, rows: 6, total: 24 },
        '4x5': { cols: 4, rows: 5, total: 20 },
        '4x4': { cols: 4, rows: 4, total: 16 },
        '3x4': { cols: 3, rows: 4, total: 12 }
    };

    const KEY_KEYBOARD_GRID = 'bCalc_keyboard_grid';
    const KEY_KEYBOARD_LAYOUT_LANDSCAPE = 'bCalc_keyboard_layout_landscape';
    const KEY_KEYBOARD_GRID_LANDSCAPE = 'bCalc_keyboard_grid_landscape';

    function isLandscapeMode() {
        return window.matchMedia('(min-aspect-ratio: 3/2)').matches;
    }

    let activeEditOrientation = isLandscapeMode() ? 'landscape' : 'portrait';

    function getKeyboardGrid(orientation = (isLandscapeMode() ? 'landscape' : 'portrait')) {
        const isLand = (orientation === 'landscape');
        const defaultGrid = '4x5';
        const key = isLand ? KEY_KEYBOARD_GRID_LANDSCAPE : KEY_KEYBOARD_GRID;
        let g = localStorage.getItem(key) || defaultGrid;
        if (!GRID_CONFIGS[g]) g = defaultGrid;
        return g;
    }

    function getKeyboardLayout(orientation = (isLandscapeMode() ? 'landscape' : 'portrait')) {
        const grid = getKeyboardGrid(orientation);
        const isLand = (orientation === 'landscape');
        const key = isLand ? KEY_KEYBOARD_LAYOUT_LANDSCAPE : KEY_KEYBOARD_LAYOUT;
        const saved = localStorage.getItem(key);
        if (saved) {
            try {
                const parsed = JSON.parse(saved);
                if (grid === '5x8' && parsed.length < 40 && PRESET_DEFAULT_LAYOUTS['5x8']) {
                    return [...PRESET_DEFAULT_LAYOUTS['5x8']];
                }
                return parsed;
            } catch(e) {}
        }
        return [...(PRESET_DEFAULT_LAYOUTS[grid] || DEFAULT_KEYBOARD_LAYOUT)];
    }

    function autoSaveSnapshot(orientation = activeEditOrientation) {
        try {
            const KEY_KEYBOARD_SNAPSHOTS = 'bCalc_keyboard_snapshots';
            const snapshots = JSON.parse(localStorage.getItem(KEY_KEYBOARD_SNAPSHOTS)) || {};
            if (!snapshots[orientation]) snapshots[orientation] = {};
            const activeKey = snapshots[orientation].activeSnapshot || 'biz';
            snapshots[orientation][activeKey] = {
                grid: currentKeyboardGrid,
                layout: [...currentKeyboardLayout]
            };
            snapshots[orientation].activeSnapshot = activeKey;
            localStorage.setItem(KEY_KEYBOARD_SNAPSHOTS, JSON.stringify(snapshots));
        } catch (e) {}
    }

    function saveKeyboardGrid(grid, orientation = activeEditOrientation) {
        const key = (orientation === 'landscape') ? KEY_KEYBOARD_GRID_LANDSCAPE : KEY_KEYBOARD_GRID;
        localStorage.setItem(key, grid);
        autoSaveSnapshot(orientation);
    }

    function saveKeyboardLayout(layout, orientation = activeEditOrientation) {
        const key = (orientation === 'landscape') ? KEY_KEYBOARD_LAYOUT_LANDSCAPE : KEY_KEYBOARD_LAYOUT;
        localStorage.setItem(key, JSON.stringify(layout));
        autoSaveSnapshot(orientation);
    }

    let currentKeyboardGrid = getKeyboardGrid(isLandscapeMode() ? 'landscape' : 'portrait');
    let currentKeyboardLayout = getKeyboardLayout(isLandscapeMode() ? 'landscape' : 'portrait');

    function syncKeyboardState(targetOrientation = null) {
        const isCustomizerOpen = document.getElementById('keyboard-settings-menu')?.classList.contains('show');
        const orient = targetOrientation || (isCustomizerOpen ? activeEditOrientation : (isLandscapeMode() ? 'landscape' : 'portrait'));
        currentKeyboardGrid = getKeyboardGrid(orient);
        currentKeyboardLayout = getKeyboardLayout(orient);
    }

    const SUPPORTED_CURRENCIES = [
        { code: 'TWD', flag: 'tw' },
        { code: 'USD', flag: 'us' },
        { code: 'JPY', flag: 'jp' },
        { code: 'KRW', flag: 'kr' },
        { code: 'EUR', flag: 'eu' },
        { code: 'CNY', flag: 'cn' },
        { code: 'MYR', flag: 'my' },
        { code: 'SGD', flag: 'sg' },
        { code: 'AUD', flag: 'au' },
        { code: 'VND', flag: 'vn' },
        { code: 'THB', flag: 'th' }
    ];

    function renderCurrencyUI() {
        const fromOptions = document.getElementById('options-from');
        const toOptions = document.getElementById('options-to');
        const rateGrid = document.querySelector('.rate-grid');
        const taxGrid = document.querySelector('.tax-grid');

        if (!fromOptions || !toOptions) return;

        // 渲染下拉選單
        const optionsHTML = SUPPORTED_CURRENCIES.map(curr => `
            <div class="dropdown-option" data-code="${curr.code}" data-flag="${curr.flag}">
                <img src="./flags/${curr.flag}.svg" class="flag-img" alt="${curr.code}">
                <span data-currency-name="${curr.code}">${I18N[currentLang].currencies[curr.code]}</span>
            </div>
        `).join('');

        fromOptions.innerHTML = optionsHTML;
        toOptions.innerHTML = optionsHTML;

        // 渲染匯率設定輸入框
        if (rateGrid) {
            rateGrid.innerHTML = SUPPORTED_CURRENCIES.map(curr => `
                <div class="rate-input-group">
                    <div class="currency-btn-group" data-code="${curr.code}">
                        <img src="./flags/${curr.flag}.svg" class="flag-img" alt="${curr.code}">
                        <span data-currency-name="${curr.code}">${curr.code}</span>
                    </div>
                    <input type="number" step="any" id="rate-input-${curr.code}" readonly>
                </div>
            `).join('');
        }

        // 渲染稅率設定輸入框
        if (taxGrid) {
            taxGrid.innerHTML = SUPPORTED_CURRENCIES.map(curr => `
                <div class="tax-input-group">
                    <img src="./flags/${curr.flag}.svg" class="flag-img" alt="${curr.code}">
                    <span class="tax-currency-label" data-currency-name="${curr.code}">${curr.code}</span>
                    <input type="number" id="tax-input-${curr.code}" value="${customTaxRates[curr.code] || 0}" readonly>
                </div>
            `).join('');
        }
    }

    const DEFAULT_TAX_RATES = { TWD: 5, JPY: 10, KRW: 10, USD: 0, EUR: 20, CNY: 13, MYR: 8, SGD: 9, AUD: 10, VND: 10, THB: 7 };
    const THEME_COLORS = ['#29b6f6', '#00e676', '#fbc02d', '#ff80ab', '#b388ff'];

    let rates = { USD: 1, TWD: 32.5, JPY: 150.0, KRW: 1350.0, EUR: 0.92, CNY: 7.25, MYR: 4.45, SGD: 1.34, AUD: 1.55, VND: 25000.0, THB: 35.0 };
    const flags = { TWD: "tw", USD: "us", JPY: "jp", KRW: "kr", EUR: "eu", CNY: "cn", MYR: "my", SGD: "sg", AUD: "au", VND: "vn", THB: "th" };
    
    let baseRateCurrency = "USD"; 
    let lastValidConvertedValue = 0; 

    /* ─── IndexedDB 資料持久化備援模組 (保護計算歷史與重要偏好設定) ─── */
    const IDB_NAME = 'BusinessCalcDB';
    const IDB_VERSION = 1;
    const IDB_STORE = 'app_data';

    function openAppDB() {
        return new Promise((resolve) => {
            if (!window.indexedDB) { resolve(null); return; }
            const req = indexedDB.open(IDB_NAME, IDB_VERSION);
            req.onupgradeneeded = (e) => {
                const db = e.target.result;
                if (!db.objectStoreNames.contains(IDB_STORE)) {
                    db.createObjectStore(IDB_STORE);
                }
            };
            req.onsuccess = (e) => resolve(e.target.result);
            req.onerror = () => resolve(null);
        });
    }

    async function saveToIDB(key, val) {
        try {
            const db = await openAppDB();
            if (!db) return;
            const tx = db.transaction(IDB_STORE, 'readwrite');
            tx.objectStore(IDB_STORE).put(val, key);
        } catch (e) { console.warn('IDB write error:', e); }
    }

    async function deleteFromIDB(key) {
        try {
            const db = await openAppDB();
            if (!db) return;
            const tx = db.transaction(IDB_STORE, 'readwrite');
            tx.objectStore(IDB_STORE).delete(key);
        } catch (e) { console.warn('IDB delete error:', e); }
    }

    async function loadFromIDB(key) {
        try {
            const db = await openAppDB();
            if (!db) return null;
            return new Promise((resolve) => {
                const tx = db.transaction(IDB_STORE, 'readonly');
                const req = tx.objectStore(IDB_STORE).get(key);
                req.onsuccess = () => resolve(req.result);
                req.onerror = () => resolve(null);
            });
        } catch (e) { return null; }
    }

    /* 從 localStorage / IndexedDB 初始化持久化資料 */
    let customTaxRates = JSON.parse(localStorage.getItem(KEY_TAX_RATES)) || {...DEFAULT_TAX_RATES};
    const rawLocalHistory = localStorage.getItem(KEY_HISTORY);
    let calcHistory = rawLocalHistory !== null ? JSON.parse(rawLocalHistory) : [];
    
    // 從 IndexedDB 非同步備份還原計算紀錄 (僅在全新安裝或 localStorage 遺失 null 時才還原，若使用者主動清空則不強行復原)
    if (rawLocalHistory === null) {
        loadFromIDB(KEY_HISTORY).then(idbHistory => {
            if (Array.isArray(idbHistory) && idbHistory.length > 0) {
                calcHistory = idbHistory;
                localStorage.setItem(KEY_HISTORY, JSON.stringify(calcHistory));
                if (typeof renderHistory === 'function') renderHistory();
            }
        });
    }

    function saveHistoryStorage() {
        localStorage.setItem(KEY_HISTORY, JSON.stringify(calcHistory));
        saveToIDB(KEY_HISTORY, calcHistory);
    }

    let decimals = localStorage.getItem(KEY_DECIMALS) !== null ? parseInt(localStorage.getItem(KEY_DECIMALS), 10) : 2;
    let isTaxExcluded = localStorage.getItem(KEY_TAX_EXCLUDED) === 'true';
    let fontStyle = localStorage.getItem(KEY_FONT_STYLE) || 'business';
    let currentLang = localStorage.getItem(KEY_LANG) || 'en';
    let trigMode = localStorage.getItem(KEY_TRIG_MODE) || 'deg'; // 'deg' | 'rad'
    
    let currentFrom = localStorage.getItem(KEY_CURRENCY_FROM) || "TWD";
    let currentTo = localStorage.getItem(KEY_CURRENCY_TO) || "TWD";

    /* 🌐 統一 IP 定位為主、GPS 定位為輔模組 (跨計算機全功能共享) */
    let detectedLocationMeta = null;
    function detectCurrencyFromCoords(lat, lng) {
        const isZh = currentLang === 'zh';
        if (lat >= 24 && lat <= 46 && lng >= 122 && lng <= 154) return { locationName: isZh ? "日本" : "Japan", currency: "JPY", flag: "🇯🇵", symbol: "¥" };
        if (lat >= 33 && lat <= 39 && lng >= 124 && lng <= 131) return { locationName: isZh ? "韓國" : "South Korea", currency: "KRW", flag: "🇰🇷", symbol: "₩" };
        if (lat >= 35 && lat <= 70 && lng >= -10 && lng <= 30) return { locationName: isZh ? "歐洲" : "Europe", currency: "EUR", flag: "🇪🇺", symbol: "€" };
        if (lat >= 24 && lat <= 50 && lng >= -125 && lng <= -66) return { locationName: isZh ? "美國" : "United States", currency: "USD", flag: "🇺🇸", symbol: "$" };
        if (lat >= 5 && lat <= 21 && lng >= 97 && lng <= 106) return { locationName: isZh ? "泰國" : "Thailand", currency: "THB", flag: "🇹🇭", symbol: "฿" };
        if (lat >= 8 && lat <= 24 && lng >= 102 && lng <= 110) return { locationName: isZh ? "越南" : "Vietnam", currency: "VND", flag: "🇻🇳", symbol: "₫" };
        if (lat >= 1.1 && lat <= 1.5 && lng >= 103.5 && lng <= 104.1) return { locationName: isZh ? "新加坡" : "Singapore", currency: "SGD", flag: "🇸🇬", symbol: "S$" };
        if (lat >= 1 && lat <= 7 && lng >= 99 && lng <= 119) return { locationName: isZh ? "馬來西亞" : "Malaysia", currency: "MYR", flag: "🇲🇾", symbol: "RM" };
        if (lat <= -10 && lat >= -44 && lng >= 112 && lng <= 154) return { locationName: isZh ? "澳洲" : "Australia", currency: "AUD", flag: "🇦🇺", symbol: "A$" };
        if (lat >= 18 && lat <= 54 && lng >= 73 && lng <= 135) return { locationName: isZh ? "中國" : "China", currency: "CNY", flag: "🇨🇳", symbol: "¥" };
        if (lat >= 21.8 && lat <= 25.3 && lng >= 119.5 && lng <= 122.5) return { locationName: isZh ? "台灣" : "Taiwan", currency: "TWD", flag: "🇹🇼", symbol: "NT$" };
        return { locationName: isZh ? "國外目的地" : "Overseas", currency: "USD", flag: "🌐", symbol: "$" };
    }

    const LOCATION_CACHE_KEY = 'app_location_ip_cache_v1';
    const LOCATION_CACHE_TTL = 60 * 60 * 1000; // 1 小時快取

    async function getIpLocationData() {
        try {
            const cachedRaw = localStorage.getItem(LOCATION_CACHE_KEY);
            if (cachedRaw) {
                const cached = JSON.parse(cachedRaw);
                if (cached && cached.timestamp && (Date.now() - cached.timestamp < LOCATION_CACHE_TTL)) {
                    return cached.data;
                }
            }
        } catch (e) {}

        try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 3500);
            const res = await fetch('https://ipwho.is/', { signal: controller.signal });
            clearTimeout(timeoutId);
            if (res.ok) {
                const data = await res.json();
                if (data && data.success !== false) {
                    try {
                        localStorage.setItem(LOCATION_CACHE_KEY, JSON.stringify({ timestamp: Date.now(), data }));
                    } catch (e) {}
                    return data;
                }
            }
        } catch (e) {
            console.warn("ipwho.is fetch failed or rate limited:", e);
        }

        // 網路或 429 限流失敗時，優先退回既有舊快取
        try {
            const cachedRaw = localStorage.getItem(LOCATION_CACHE_KEY);
            if (cachedRaw) {
                const cached = JSON.parse(cachedRaw);
                if (cached && cached.data) return cached.data;
            }
        } catch (e) {}

        // 若無快取，利用本地時區自動產生備援定位資料並快取 1 小時，防止重複對 API 發出請求
        let fallbackData = null;
        try {
            const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
            let code = 'TW', country = 'Taiwan', currencyCode = 'TWD';
            if (tz.includes('Seoul')) { code = 'KR'; country = 'South Korea'; currencyCode = 'KRW'; }
            else if (tz.includes('Tokyo')) { code = 'JP'; country = 'Japan'; currencyCode = 'JPY'; }
            else if (tz.includes('Shanghai') || tz.includes('Chongqing')) { code = 'CN'; country = 'China'; currencyCode = 'CNY'; }
            else if (tz.includes('Kuala_Lumpur') || tz.includes('Kuching')) { code = 'MY'; country = 'Malaysia'; currencyCode = 'MYR'; }
            else if (tz.includes('Singapore')) { code = 'SG'; country = 'Singapore'; currencyCode = 'SGD'; }
            else if (tz.includes('Sydney') || tz.includes('Melbourne') || tz.includes('Brisbane') || tz.includes('Perth') || tz.startsWith('Australia/')) { code = 'AU'; country = 'Australia'; currencyCode = 'AUD'; }
            else if (tz.includes('Ho_Chi_Minh') || tz.includes('Hanoi')) { code = 'VN'; country = 'Vietnam'; currencyCode = 'VND'; }
            else if (tz.includes('Bangkok')) { code = 'TH'; country = 'Thailand'; currencyCode = 'THB'; }
            else if (tz.startsWith('America/')) { code = 'US'; country = 'United States'; currencyCode = 'USD'; }
            else if (tz.startsWith('Europe/')) { code = 'EU'; country = 'Europe'; currencyCode = 'EUR'; }

            fallbackData = { country_code: code, country: country, currency: { code: currencyCode } };
            try {
                localStorage.setItem(LOCATION_CACHE_KEY, JSON.stringify({ timestamp: Date.now(), data: fallbackData }));
            } catch (e) {}
        } catch (e) {}

        return fallbackData;
    }

    function fetchUnifiedLocationAndCurrency(onSuccess) {
        // 1. IP 定位優先 (含 1 小時 LocalStorage 快取與備援)
        const isZh = currentLang === 'zh';
        const countryCurrMap = {
            TW: { locationName: isZh ? "台灣" : "Taiwan", currency: "TWD", flag: "🇹🇼", symbol: "NT$" },
            JP: { locationName: isZh ? "日本" : "Japan", currency: "JPY", flag: "🇯🇵", symbol: "¥" },
            KR: { locationName: isZh ? "韓國" : "South Korea", currency: "KRW", flag: "🇰🇷", symbol: "₩" },
            US: { locationName: isZh ? "美國" : "United States", currency: "USD", flag: "🇺🇸", symbol: "$" },
            EU: { locationName: isZh ? "歐洲" : "Europe", currency: "EUR", flag: "🇪🇺", symbol: "€" },
            CN: { locationName: isZh ? "中國" : "China", currency: "CNY", flag: "🇨🇳", symbol: "¥" },
            TH: { locationName: isZh ? "泰國" : "Thailand", currency: "THB", flag: "🇹🇭", symbol: "฿" },
            VN: { locationName: isZh ? "越南" : "Vietnam", currency: "VND", flag: "🇻🇳", symbol: "₫" },
            SG: { locationName: isZh ? "新加坡" : "Singapore", currency: "SGD", flag: "🇸🇬", symbol: "S$" },
            MY: { locationName: isZh ? "馬來西亞" : "Malaysia", currency: "MYR", flag: "🇲🇾", symbol: "RM" },
            AU: { locationName: isZh ? "澳洲" : "Australia", currency: "AUD", flag: "🇦🇺", symbol: "A$" }
        };

        getIpLocationData()
            .then(data => {
                if (data && data.country_code) {
                    const meta = countryCurrMap[data.country_code] || {
                        locationName: data.country || data.city || (isZh ? "所在地" : "Location"),
                        currency: (data.currency && data.currency.code) || "USD",
                        flag: "🌐",
                        symbol: (data.currency && data.currency.symbol) || "$"
                    };
                    detectedLocationMeta = { source: 'IP', ...meta };
                    if (typeof onSuccess === 'function') onSuccess(detectedLocationMeta);
                } else {
                    throw new Error('IP lookup unavailable');
                }
            })
            .catch(() => {
                // 2. IP 失敗時自動以 GPS 定位為輔
                if (navigator.geolocation) {
                    navigator.geolocation.getCurrentPosition(
                        (pos) => {
                            const meta = detectCurrencyFromCoords(pos.coords.latitude, pos.coords.longitude);
                            detectedLocationMeta = { source: 'GPS', lat: pos.coords.latitude, lng: pos.coords.longitude, ...meta };
                            if (typeof onSuccess === 'function') onSuccess(detectedLocationMeta);
                        },
                        () => {
                            // 預設切回當前選擇之源幣別
                            detectedLocationMeta = { source: 'Default', locationName: isZh ? "預設" : "Default", currency: currentFrom || "TWD", flag: "📍", symbol: "$" };
                            if (typeof onSuccess === 'function') onSuccess(detectedLocationMeta);
                        },
                        { timeout: 3000, maximumAge: 3600000 }
                    );
                } else {
                    detectedLocationMeta = { source: 'Default', locationName: isZh ? "預設" : "Default", currency: currentFrom || "TWD", flag: "📍", symbol: "$" };
                    if (typeof onSuccess === 'function') onSuccess(detectedLocationMeta);
                }
            });
    }
    window.fetchUnifiedLocationAndCurrency = fetchUnifiedLocationAndCurrency;

    /* ─── 輕量狀態管理中心 (Pub/Sub Store: 解耦狀態與 UI 渲染、支援跨模組精確同步) ─── */
    class CalculatorStore {
        constructor() {
            this._state = {
                currentInput: "0",
                isEvaluated: false,
                memoryValue: 0
            };
            this._listeners = new Map();
        }

        get(key) {
            return this._state[key];
        }

        set(key, val, options = {}) {
            const oldVal = this._state[key];
            if (oldVal === val && !options.force) return;
            this._state[key] = val;
            const keyListeners = this._listeners.get(key) || [];
            for (let i = 0; i < keyListeners.length; i++) {
                try { keyListeners[i](val, oldVal, options); } catch (e) { console.error('Store listener error:', e); }
            }
            const allListeners = this._listeners.get('*') || [];
            for (let i = 0; i < allListeners.length; i++) {
                try { allListeners[i](key, val, oldVal, options); } catch (e) { console.error('Store * listener error:', e); }
            }
        }

        subscribe(key, fn) {
            if (!this._listeners.has(key)) {
                this._listeners.set(key, []);
            }
            this._listeners.get(key).push(fn);
            return () => {
                const list = this._listeners.get(key) || [];
                this._listeners.set(key, list.filter(cb => cb !== fn));
            };
        }
    }

    const CalcStore = new CalculatorStore();
    window.CalcStore = CalcStore;

    // 將內部狀態綁定至 CalcStore 監聽器，保持向下相容性
    let currentInput = "0", isEvaluated = false;
    let memoryValue = 0;
    try {
        const savedMem = localStorage.getItem(KEY_MEMORY);
        if (savedMem !== null && savedMem !== '' && savedMem !== '0') {
            memoryValue = (typeof math !== 'undefined' && math.bignumber) ? math.bignumber(savedMem) : parseFloat(savedMem) || 0;
            CalcStore._state.memoryValue = memoryValue;
        }
    } catch (e) { memoryValue = 0; }

    CalcStore.subscribe('currentInput', (val, oldVal, opts) => {
        currentInput = val;
        if (!opts || !opts.silent) {
            updateDisplay(opts && opts.animType ? opts.animType : 'none');
        }
    });

    CalcStore.subscribe('isEvaluated', (val) => {
        isEvaluated = val;
    });

    CalcStore.subscribe('memoryValue', (val) => {
        memoryValue = val;
        try {
            const memStr = (val === 0 || val === '0' || !val) ? '0' : val.toString();
            localStorage.setItem(KEY_MEMORY, memStr);
        } catch (e) {}
        updateMemoryIndicator();
    });

    let activeHistoryItem = null;
    let activeHistoryIndex = -1;
    let historyMenuEvent = null;
    let toastTimer = null;
    const menuTimers = {};

    function clearMenuTimer(menuId) {
        if (menuTimers[menuId]) {
            clearTimeout(menuTimers[menuId]);
            delete menuTimers[menuId];
        }
    }

    function updateMenuOpenState() {
        const isAnyMenuOpen = !!document.querySelector('.overlay-menu.show');
        document.querySelector('.phone-container')?.classList.toggle('menu-open', isAnyMenuOpen);
    }

    function closeAllMenus() {
        document.querySelectorAll('.overlay-menu').forEach(menu => {
            clearMenuTimer(menu.id);
            menu.classList.remove('show');
            menu.style.animation = 'none';
        });
        updateMenuOpenState();
    }

    function throttle(func, limit) {
        let inThrottle;
        return function(...args) {
            const context = this;
            if (!inThrottle) {
                func.apply(context, args);
                inThrottle = true;
                setTimeout(() => inThrottle = false, limit);
            }
        }
    }

    // 使用 BigNumber 避免 0.1+0.2 等二進位浮點誤差
    if (typeof math !== 'undefined' && math.config) {
        math.config({ number: 'BigNumber', precision: 64 });
    } else {
        console.warn('[BusinessCalc] math.js 尚未就緒，請檢查 math.min.js 載入路徑');
    }

    function autoCloseParentheses(expr) {
        const openCount = (expr.match(/\(/g) || []).length;
        const closeCount = (expr.match(/\)/g) || []).length;
        const missing = openCount - closeCount;
        return missing > 0 ? expr + ')'.repeat(missing) : expr;
    }

    function preprocessPercent(expr) {
        // Commercial mode (Casio style: 1000 + 10% = 1100, 1000 - 10% = 900, 1000 * 10% = 100, 1000 / 10% = 10000)
        let processed = expr;
        let prev = "";
        while (prev !== processed && /([+\-])([0-9.]+)%/.test(processed)) {
            prev = processed;
            processed = processed.replace(/(.+?)([+\-])([0-9.]+)%/g, (match, base, op, pct) => {
                if (/[\*\/]$/.test(base)) return match;
                return `(${base})${op}((${base})*(${pct}/100))`;
            });
        }
        processed = processed.replace(/([0-9.]+)%/g, "($1/100)");
        return processed;
    }

    function safeEvaluate(expr) {
        let prepared = expr.replace(/×/g, '*').replace(/÷/g, '/').replace(/π/g, 'pi');
        prepared = prepared.replace(/\bln\(/g, 'log(').replace(/\blog\(/g, 'log10(');
        // 角度模式：將 sin/cos/tan 的參數從角度轉成弧度
        if (trigMode === 'deg') {
            prepared = prepared.replace(/\b(sin|cos|tan)\(/g, '__trigDeg_$1(');
        }
        const sanitized = prepared.replace(/[^0-9\+\-\*\/\(\)\.%\^!,a-zA-Z_]/g, '');
        if (!sanitized) return math.bignumber(NaN);
        let preprocessed = preprocessPercent(sanitized);
        // 支援 GeoGebra 語法 log(base, value) 與 log_a(b)：轉為 mathjs 的 log(value, base)
        preprocessed = preprocessed.replace(/\blog\(([^,()]+),([^()]+)\)/g, 'log($2,$1)');
        preprocessed = preprocessed.replace(/\blog_([0-9.]+)\(([^()]+)\)/g, 'log($2,$1)');
        const scope = {
            __trigDeg_sin: (x) => Math.sin(x * Math.PI / 180),
            __trigDeg_cos: (x) => Math.cos(x * Math.PI / 180),
            __trigDeg_tan: (x) => Math.tan(x * Math.PI / 180)
        };
        return trigMode === 'deg'
            ? math.evaluate(preprocessed, scope)
            : math.evaluate(preprocessed);
    }

    const TRIG_KEY_IDS = ['sin', 'cos', 'tan'];

    function updateTrigModeIndicatorVisibility(layout) {
        const el = document.getElementById('trig-mode-indicator');
        if (!el) return;
        const hasTrig = layout && layout.some(k => TRIG_KEY_IDS.includes(k));
        el.classList.toggle('trig-visible', !!hasTrig);
    }

    function updateTrigModeIndicator() {
        const el = document.getElementById('trig-mode-indicator');
        if (el) {
            el.textContent = trigMode === 'deg' ? 'DEG' : 'RAD';
            el.classList.toggle('active', true);
            el.classList.toggle('rad', trigMode === 'rad');
        }
        document.querySelectorAll('.graph-angle-tag').forEach(tag => {
            tag.textContent = trigMode === 'deg' ? 'DEG' : 'RAD';
            tag.classList.toggle('rad', trigMode === 'rad');
        });
        // 初始化時根據當前佈局決定是否顯示
        if (typeof currentKeyboardLayout !== 'undefined') {
            updateTrigModeIndicatorVisibility(currentKeyboardLayout);
        }
    }

    function toggleTrigMode() {
        trigMode = trigMode === 'deg' ? 'rad' : 'deg';
        localStorage.setItem(KEY_TRIG_MODE, trigMode);
        updateTrigModeIndicator();
        // 若已有計算結果，重新計算
        if (isEvaluated && currentInput !== '0') {
            try {
                const val = safeEvaluate(currentInput);
                CalcStore.set('currentInput', resultToInputString(val), { animType: 'result' });
            } catch(e) {}
        }
    }

    /* 🧼 浮點數尾數噪點過濾 (徹底消除 0.1 + 0.2 = 0.30000000000000004 等 IEEE 754 誤差) */
    function stripFloatEpsilon(val) {
        if (val === null || val === undefined) return "0";
        const bn = math.isBigNumber(val) ? val : math.bignumber(String(val));
        if (!bn.isFinite()) return "Error";
        let num = bn.toNumber();
        if (!isNaN(num) && Math.abs(num) < 1e14 && Math.abs(num) > 1e-14) {
            let rounded = parseFloat(num.toPrecision(14));
            if (!isNaN(rounded)) return rounded.toString();
        }
        let str = bn.toFixed(10);
        if (str.includes('.')) str = str.replace(/\.?0+$/, '');
        return str;
    }

    function resultToInputString(val) {
        const bn = math.isBigNumber(val) ? val : math.bignumber(String(val));
        if (!bn.isFinite()) return "Error";
        return stripFloatEpsilon(bn);
    }

    function getDetailedErrorMsg(expr, err) {
        const openCount = (expr.match(/\(/g) || []).length;
        const closeCount = (expr.match(/\)/g) || []).length;
        if (openCount !== closeCount) {
            return I18N[currentLang].errUnclosedParen || "UNCLOSED PARENTHESIS";
        }
        if (/\/\s*0(?![.\d])/.test(expr) || /\/\s*0\.0+(?![1-9])/.test(expr)) {
            return I18N[currentLang].errDivideZero || "CANNOT DIVIDE BY ZERO";
        }
        if (err && err.message && err.message.toLowerCase().includes('parenthes')) {
            return I18N[currentLang].errUnclosedParen || "UNCLOSED PARENTHESIS";
        }
        return I18N[currentLang].errSyntax || "SYNTAX ERROR";
    }

    function updateMemoryIndicator() {
        const memEl = document.getElementById('mem-indicator');
        if (!memEl) return;
        const hasMem = (memoryValue !== 0 && memoryValue !== '0' && memoryValue !== null && memoryValue !== undefined);
        memEl.classList.toggle('active', !!hasMem);
    }

    // 預快取 haptic toggle 參考，避免每次查詢 DOM
    let _hapticToggleEl = null;
    function getHapticToggle() {
        if (!_hapticToggleEl) _hapticToggleEl = document.getElementById('haptic-toggle');
        return _hapticToggleEl;
    }

    /* ─── Web Audio API 超短觸覺聲學脈衝 (針對 iOS Safari 不支援 navigator.vibrate 的完美跨平台觸覺解法) ─── */
    let _audioCtx = null;
    function getAudioContext() {
        if (navigator.userActivation && !navigator.userActivation.hasBeenActive) {
            return null;
        }
        if (!_audioCtx) {
            const AudioCtxClass = window.AudioContext || window.webkitAudioContext;
            if (AudioCtxClass) {
                _audioCtx = new AudioCtxClass();
            }
        }
        if (_audioCtx && _audioCtx.state === 'suspended') {
            _audioCtx.resume().catch(() => {});
        }
        return _audioCtx;
    }

    // 在使用者首次點擊/觸摸網頁時解鎖 AudioContext (iOS 規範)
    function unlockAudioContextOnGesture() {
        const unlock = () => {
            getAudioContext();
            window.removeEventListener('touchstart', unlock, true);
            window.removeEventListener('pointerdown', unlock, true);
        };
        window.addEventListener('touchstart', unlock, { capture: true, passive: true });
        window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
    }
    unlockAudioContextOnGesture();

    function playAcousticHaptic(isError = false) {
        try {
            const ctx = getAudioContext();
            if (!ctx) return;
            const now = ctx.currentTime;
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();

            osc.onended = () => {
                try {
                    osc.disconnect();
                    gain.disconnect();
                } catch(e) {}
            };

            if (isError) {
                // 錯誤警示觸覺脈衝 (雙重鋸齒波 160Hz -> 50Hz)
                osc.type = 'sawtooth';
                osc.frequency.setValueAtTime(160, now);
                osc.frequency.exponentialRampToValueAtTime(50, now + 0.08);

                gain.gain.setValueAtTime(0.3, now);
                gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(now);
                osc.stop(now + 0.08);
            } else {
                // 一般按鍵擬真觸覺脈衝 (14ms 超短低頻正弦波 130Hz -> 30Hz)
                osc.type = 'sine';
                osc.frequency.setValueAtTime(130, now);
                osc.frequency.exponentialRampToValueAtTime(30, now + 0.014);

                gain.gain.setValueAtTime(0.35, now);
                gain.gain.exponentialRampToValueAtTime(0.001, now + 0.014);

                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(now);
                osc.stop(now + 0.014);
            }
        } catch (e) {}
    }

    let hasUserInteracted = false;
    if (typeof window !== 'undefined') {
        const markUserInteraction = () => { hasUserInteracted = true; };
        ['pointerdown', 'touchstart', 'mousedown', 'keydown', 'click'].forEach(evt => {
            window.addEventListener(evt, markUserInteraction, { capture: true, once: true });
        });
    }

    /* ─── 觸覺震動引擎（支援 Android 實體震動 + iOS 擬巧觸覺雙引擎） ─── */
    function triggerVibration(isError = false) {
        const toggle = getHapticToggle();
        if (!toggle || !toggle.checked) return;

        let didVibrate = false;

        const canVibrate = hasUserInteracted || (typeof navigator !== 'undefined' && navigator.userActivation && navigator.userActivation.hasBeenActive);

        if (canVibrate && typeof navigator !== 'undefined' && navigator.vibrate) {
            try {
                didVibrate = navigator.vibrate(isError ? [35, 40, 35] : 8);
            } catch (e) {}
        }

        const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
        if (isIOS || !didVibrate) {
            playAcousticHaptic(isError);
        }

        const iosSwitch = document.getElementById('ios-haptic-switch');
        if (iosSwitch) {
            iosSwitch.checked = !iosSwitch.checked;
        }
    }

    /* ─── B. 智慧型點擊/觸控防誤觸機制 (精確區分滑動與點擊) ─── */
    function attachSmartTap(el, callback, options = {}) {
        if (!el) return;
        const distanceThreshold = options.threshold || 8;
        let startX = 0;
        let startY = 0;
        let isTracking = false;
        let hasMoved = false;
        let activePointerId = null;
        let targetEl = null;

        let initialScrollTop = 0;
        let initialScrollLeft = 0;
        let scrollParent = null;

        function getScrollParent(node) {
            let parent = node ? (node.parentElement || node.parentNode) : null;
            while (parent && parent !== document.body && parent !== document.documentElement) {
                if (parent.nodeType !== 1) break;
                const style = window.getComputedStyle(parent);
                if (['scroll', 'auto'].includes(style.overflowY) || ['scroll', 'auto'].includes(style.overflowX)) {
                    return parent;
                }
                parent = parent.parentElement;
            }
            return null;
        }

        const onPointerDown = (e) => {
            if (e.button !== undefined && e.button !== 0) return;

            if (options.selector) {
                targetEl = e.target.closest(options.selector);
                if (!targetEl) return;
            } else {
                targetEl = el;
            }

            isTracking = true;
            hasMoved = false;
            activePointerId = e.pointerId;
            startX = e.clientX;
            startY = e.clientY;

            scrollParent = getScrollParent(targetEl) || (el.nodeType === 1 ? el : null);
            if (scrollParent) {
                initialScrollTop = scrollParent.scrollTop || 0;
                initialScrollLeft = scrollParent.scrollLeft || 0;
            }

            if (options.activeClass && targetEl) {
                targetEl.classList.add(options.activeClass);
            }

            window.addEventListener('pointermove', onPointerMove, { passive: true });
            window.addEventListener('pointerup', onPointerUp);
            window.addEventListener('pointercancel', onPointerCancel);
        };

        const onPointerMove = (e) => {
            if (!isTracking || e.pointerId !== activePointerId) return;

            const dx = Math.abs(e.clientX - startX);
            const dy = Math.abs(e.clientY - startY);

            if (dx > distanceThreshold || dy > distanceThreshold) {
                hasMoved = true;
            }

            if (scrollParent) {
                if (Math.abs((scrollParent.scrollTop || 0) - initialScrollTop) > 3 ||
                    Math.abs((scrollParent.scrollLeft || 0) - initialScrollLeft) > 3) {
                    hasMoved = true;
                }
            }

            if (hasMoved && options.activeClass && targetEl) {
                targetEl.classList.remove(options.activeClass);
            }
        };

        const onPointerUp = (e) => {
            if (!isTracking || e.pointerId !== activePointerId) return;

            if (scrollParent) {
                if (Math.abs((scrollParent.scrollTop || 0) - initialScrollTop) > 3 ||
                    Math.abs((scrollParent.scrollLeft || 0) - initialScrollLeft) > 3) {
                    hasMoved = true;
                }
            }

            const dx = Math.abs(e.clientX - startX);
            const dy = Math.abs(e.clientY - startY);
            if (dx > distanceThreshold || dy > distanceThreshold) {
                hasMoved = true;
            }

            if (options.activeClass && targetEl) {
                targetEl.classList.remove(options.activeClass);
            }

            if (!hasMoved && targetEl && !e.defaultPrevented && !targetEl._suppressSmartTap) {
                if (options.preventDefault && e.cancelable) e.preventDefault();
                callback(e, targetEl);
            }
            if (targetEl && targetEl._suppressSmartTap) {
                delete targetEl._suppressSmartTap;
            }

            cleanup();
        };

        const onPointerCancel = () => {
            if (options.activeClass && targetEl) {
                targetEl.classList.remove(options.activeClass);
            }
            cleanup();
        };

        const cleanup = () => {
            isTracking = false;
            activePointerId = null;
            targetEl = null;
            window.removeEventListener('pointermove', onPointerMove);
            window.removeEventListener('pointerup', onPointerUp);
            window.removeEventListener('pointercancel', onPointerCancel);
        };

        el.addEventListener('pointerdown', onPointerDown);

        el.addEventListener('contextmenu', (e) => {
            if (options.selector && e.target.closest(options.selector)) {
                e.preventDefault();
            } else if (!options.selector) {
                e.preventDefault();
            }
        });
    }

    function attachZeroLatencyTap(el, callback) {
        attachSmartTap(el, callback);
    }

    function triggerErrorFeedback(specificMsg) {
        triggerVibration(true);
        showToastMsg(specificMsg || I18N[currentLang].toastInvalidExpr);
    }

    /* ─── 動態文字自動縮放與水平滾動引擎（iOS 級漸進縮放與橫向滾動排程，具備超短字串零 Reflow 快速通道） ─── */
    const MIN_SCALE_RATIO = 0.48;
    let batchDisplayRaf = null;
    function requestBatchDisplayUpdate() {
        if (batchDisplayRaf) return;
        batchDisplayRaf = requestAnimationFrame(() => {
            batchDisplayRaf = null;
            if (!DOM.resultScaler) DOM.init();

            const items = [
                { s: DOM.resultScaler, w: DOM.resultWrapper, screen: DOM.resultScreen, key: 'resultWrapper' },
                { s: DOM.formulaScaler, w: DOM.formulaWrapper, screen: DOM.formulaScreen, key: 'formulaWrapper' },
                { s: DOM.convertedScaler, w: DOM.convertedWrapper, screen: DOM.convertedScreen, key: 'convertedWrapper' }
            ];

            // 1. [Read Phase: 集中批次讀取寬度，避免交錯 Reflow；短字串略過量測直接歸位]
            const measurements = [];
            for (let i = 0; i < items.length; i++) {
                const { s, w, screen, key } = items[i];
                if (!s || !w) continue;
                const textLen = (screen ? (screen.textContent || '').length : 0);
                const containerWidth = cachedWidths[key] || (cachedWidths[key] = w.clientWidth);

                // 🔥 快速通道：小於 8 字元時必定在單行寬度內，免讀取 scrollWidth 引發 Reflow
                if (textLen <= 7 && containerWidth > 200 && s.dataset.currentRatio === '1') {
                    continue;
                }

                // s 為 width: max-content，其 scrollWidth 是字串真實未受限之排版寬度
                const contentWidth = s.scrollWidth;
                const ratio = (contentWidth > containerWidth && containerWidth > 0) ? Math.max(containerWidth / contentWidth, MIN_SCALE_RATIO) : 1;
                measurements.push({ s, w, ratio, contentWidth, containerWidth });
            }

            // 2. [Write Phase: 集中批次寫入樣式與滾動位置]
            for (let i = 0; i < measurements.length; i++) {
                const { s, w, ratio, contentWidth, containerWidth } = measurements[i];
                const prevRatio = parseFloat(s.dataset.currentRatio || '1');
                s.dataset.currentRatio = ratio;
                if (ratio < 1) {
                    // 當寬度大於容器時，LTR 排版下 margin-left: auto 會折疊為 0 (靠左對齊 x=0)
                    // 因此 transformOrigin 必須為 left center，縮放後右邊界正好延伸至 containerWidth，100% 貼滿整行且絕不吃字
                    s.style.transformOrigin = 'left center';
                    s.style.transform = `scale(${ratio}) translate3d(0, 0, 0)`;
                } else if (prevRatio !== 1) {
                    s.style.transformOrigin = 'right center';
                    s.style.transform = 'scale(1) translate3d(0, 0, 0)';
                }
                
                const visualContentWidth = contentWidth * ratio;
                // 僅在縮小至極限 (MIN_SCALE_RATIO) 且視覺寬度依然大於容器寬度時才開啟水平滾動
                if (visualContentWidth > containerWidth + 1 && ratio <= MIN_SCALE_RATIO + 0.001) {
                    const maxScroll = Math.max(0, visualContentWidth - containerWidth);
                    w.scrollLeft = maxScroll;
                } else if (w.scrollLeft !== 0) {
                    // 動態縮放階段 (ratio = containerWidth / contentWidth)，視覺寬度正好 100% 填滿整行，滾動位置強制設為 0
                    w.scrollLeft = 0;
                }
            }
        });
    }

    function autoScaleText(scalerKey, wrapperKey) {
        requestBatchDisplayUpdate();
    }

    /* 🔥 高效能字串千分位格式化（防止大數精確度遺失與避免物件建立開銷） */
    function formatInputDisplay(inputStr) {
        return inputStr.replace(/(\d+)(\.\d*)?/g, (match, p1, p2) => {
            const formattedInt = p1.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
            return formattedInt + (p2 || '');
        });
    }

    // 將純文字字串中的 ^指數 轉換為右上角 <sup> 上標 HTML（手寫次方樣式）
    function renderSuperscript(str) {
        // 先 escape 特殊 HTML 字元（避免 XSS），再把 ^... 替換為 <sup>
        const escaped = str
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
        // 匹配 ^ 後面所有連續的數字、負號、小數點（支援負指數與小數指數）
        return escaped.replace(/\^([\-\d.]+)/g, '<sup>$1</sup>');
    }

    function formatNumber(num) {
        if (num === null || num === undefined) return "0";
        if (num === "Error") return "Error";

        // 科學記號模式：當數值為大數 (|bn| >= 1e12 或非零極小數 |bn| < 1e-6) 時，以標準科學記號格式化
        if (largeNumberFormat === 'scientific') {
            try {
                const bn = math.isBigNumber(num) ? num : math.bignumber(String(num).replace(/,/g, ''));
                if (bn.isFinite()) {
                    const absBn = bn.abs();
                    if (absBn.gte(math.bignumber('1e12')) || (!absBn.isZero() && absBn.lt(math.bignumber('1e-6')))) {
                        return math.format(bn, { notation: 'exponential', precision: 10 });
                    }
                }
            } catch (e) {
                // fallback to regular format
            }
        }

        const str = stripFloatEpsilon(num);
        if (str === "Error") return "Error";
        const parts = str.split(".");
        parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
        return parts.join(".");
    }

    function scrollDisplayToEnd() {
        requestBatchDisplayUpdate();
    }

    /* 🔥 即時運算與動態介面更新邏輯（極致批次排程，零佈局抖動） */
    function updateDisplay(animType = 'none') {
        if (!DOM.resultScreen) DOM.init();
        const { resultScreen, formulaScreen, convertedScreen } = DOM;
        if (!resultScreen) return;

        // 1. [Read Phase] 若為 append 動畫，在 DOM 變更前記錄舊右邊界座標
        const oldResultRight = (animType === 'append') ? resultScreen.getBoundingClientRect().right : 0;

        let formattedInput = "";
        if (isEvaluated) {
            formattedInput = formatNumber(currentInput);
        } else {
            formattedInput = formatInputDisplay(currentInput);
        }

        // 2. [Write Phase: Result Screen & Animation & Cursor]
        if (!isEvaluated && cursorPos !== null && cursorPos >= 0 && cursorPos <= currentInput.length) {
            // 在游標位置精確插入閃爍游標
            let rawIdx = 0, fmtIdx = 0;
            while (rawIdx < cursorPos && fmtIdx < formattedInput.length) {
                if (formattedInput[fmtIdx] === ',') fmtIdx++;
                else { rawIdx++; fmtIdx++; }
            }
            const before = formattedInput.slice(0, fmtIdx);
            const after = formattedInput.slice(fmtIdx);
            resultScreen.innerHTML = renderSuperscript(before) + '<span class="formula-cursor"></span>' + renderSuperscript(after);
        } else if (animType === 'append' && formattedInput.length > 0) {
            // 先對完整輸入做次方 HTML 轉換，再用 DOM 把最後可見字元包入 .new-digit
            const fullHTML = renderSuperscript(formattedInput);

            // 找到「最後一個可見字元」的分割點：倒著掃 HTML 找到最後一個非標籤字元
            // 策略：從 fullHTML 末尾找最後的文字字元（排除 HTML 結尾標籤）
            let splitIdx = fullHTML.length;
            for (let i = fullHTML.length - 1; i >= 0; i--) {
                if (fullHTML[i] === '>') break;   // 到了結尾標籤 > 就停
                if (fullHTML[i] !== '<') { splitIdx = i; break; }  // 找到文字字元
            }
            const baseHTML = fullHTML.slice(0, splitIdx);
            const lastCharHTML = fullHTML.slice(splitIdx);
            resultScreen.innerHTML = '<span class="existing-digits">' + baseHTML + '</span><span class="new-digit">' + lastCharHTML + '</span>';

            // 既有數字往左平順位移動畫 (僅在未縮放 100% 狀態下執行 FLIP 補幀，避免動態縮放/滾動時與容器縮放動畫衝突)
            const currentRatio = parseFloat(DOM.resultScaler?.dataset?.currentRatio || 1);
            if (baseHTML.length > 0 && oldResultRight > 0 && currentRatio >= 0.98) {
                const existingEl = resultScreen.querySelector('.existing-digits');
                if (existingEl) {
                    const newExistingRight = existingEl.getBoundingClientRect().right;
                    const shiftX = oldResultRight - newExistingRight;

                    if (Math.abs(shiftX) > 0.5 && Math.abs(shiftX) < 300) {
                        existingEl.animate([
                            { transform: `translate3d(${shiftX}px, 0, 0)` },
                            { transform: 'translate3d(0, 0, 0)' }
                        ], {
                            duration: 180,
                            easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
                            fill: 'none'
                        });
                    }
                }
            }
        } else {
            resultScreen.innerHTML = renderSuperscript(formattedInput);
            if (animType === 'delete') {
                resultScreen.classList.remove('anim-delete');
                requestAnimationFrame(() => {
                    resultScreen.classList.add('anim-delete');
                });
            } else if (animType === 'clear') {
                resultScreen.classList.remove('anim-clear');
                requestAnimationFrame(() => {
                    resultScreen.classList.add('anim-clear');
                });
            }
        }

        // Write Phase: Formula Screen
        if (!isEvaluated) {
            try {
                let evalVal = safeEvaluate(autoCloseParentheses(currentInput));
                if (math.isBigNumber(evalVal) && evalVal.isFinite()) {
                    formulaScreen.textContent = "= " + formatNumber(evalVal);
                } else {
                    formulaScreen.textContent = "";
                }
            } catch(e) {
                formulaScreen.textContent = "";
            }
        }

        // Batch Scale & Converted Update
        requestBatchDisplayUpdate();
        throttledExchange();

        if (isTaxExcluded) {
            convertedScreen.classList.add('tax-excluded-text');
        } else {
            convertedScreen.classList.remove('tax-excluded-text');
        }
    }

    function calculateExchange() {
        try {
            const evalResult = safeEvaluate(autoCloseParentheses(currentInput));
            if (math.isBigNumber(evalResult) && evalResult.isFinite()) {
                let val = evalResult;
                if (isTaxExcluded) {
                    const taxRate = math.divide(customTaxRates[currentFrom] || 0, 100);
                    val = math.divide(val, math.add(1, taxRate));
                }
                const fromRate = rates[currentFrom] || 1;
                const toRate = rates[currentTo] || 1;
                lastValidConvertedValue = parseFloat(
                    math.format(math.multiply(math.divide(val, fromRate), toRate), { notation: 'fixed', precision: decimals + 4 })
                );
            }
        } catch(e) {
            /* keep lastValidConvertedValue */
        }

        const toCurrText = I18N[currentLang].currShort[currentTo] || currentTo;
        if (DOM.convertedScreen) {
            DOM.convertedScreen.textContent = `≈ ${lastValidConvertedValue.toFixed(decimals)} ${toCurrText}`;
        }
        requestBatchDisplayUpdate();
    }

    // 節流版：連續輸入時限制匯率運算頻率（100ms 一次），使用者不會感知延遲
    const throttledExchange = throttle(calculateExchange, 100);

    function instantInput(e, funcName, param) {
        // 觸發物理回饋（統一使用新引擎，正常點擊一律 false）
        triggerVibration(false);

        if (funcName !== 'evaluateExpr') {
            hideCategoryBubble();
        }

        // B. 處理計算與 UI 邏輯
        requestAnimationFrame(() => {
            const activeMode = (window.ModeManager && typeof window.ModeManager.getMode === 'function')
                ? window.ModeManager.getMode()
                : (document.body?.dataset?.bcalcMode || 'general');

            if (activeMode === 'research' && window.GraphCalc && typeof window.GraphCalc.handleCalculatorKey === 'function') {
                if (window.GraphCalc.handleCalculatorKey(funcName, param)) {
                    return;
                }
            }

            let animType = 'none';

            if (funcName === 'inputNum') {
                if (isEvaluated) { 
                    currentInput = param === "." ? "0." : param; 
                    isEvaluated = false; 
                    cursorPos = null;
                } else {
                    if (cursorPos !== null && cursorPos >= 0 && cursorPos <= currentInput.length) {
                        if (currentInput === "0" && cursorPos === 1 && param !== ".") {
                            currentInput = param;
                            cursorPos = 1;
                        } else {
                            currentInput = currentInput.slice(0, cursorPos) + param + currentInput.slice(cursorPos);
                            cursorPos += param.length;
                        }
                    } else {
                        if (param === ".") {
                            const currentTokens = currentInput.split(/[\+\-\×\÷\%\(\)]/);
                            const lastToken = currentTokens[currentTokens.length - 1];
                            if (lastToken.includes('.')) return; 

                            const lastChar = currentInput.slice(-1);
                            if (['+', '-', '×', '÷', '(', '%'].includes(lastChar) || currentInput === "") {
                                currentInput += "0.";
                            } else {
                                currentInput += ".";
                            }
                        } else {
                            if (currentInput === "0") currentInput = param;
                            else currentInput += param;
                        }
                    }
                }
                animType = 'append';
            } else if (funcName === 'inputOperator') {
                isEvaluated = false;
                if (cursorPos !== null && cursorPos >= 0 && cursorPos <= currentInput.length) {
                    currentInput = currentInput.slice(0, cursorPos) + param + currentInput.slice(cursorPos);
                    cursorPos += param.length;
                } else {
                    if (currentInput.endsWith('.')) {
                        currentInput = currentInput.slice(0, -1);
                    }
                    const lastChar = currentInput.slice(-1);
                    if (['+', '-', '×', '÷'].includes(lastChar) && param !== '%') {
                        currentInput = currentInput.slice(0, -1) + param;
                    } else {
                        currentInput += param;
                    }
                }
                animType = 'append';
            } else if (funcName === 'clearAll') {
                currentInput = "0"; isEvaluated = false; cursorPos = null;
                lastValidConvertedValue = 0;
                document.getElementById('formula-screen').textContent = "0";
                animType = 'clear';
            } else if (funcName === 'backspace') {
                if (isEvaluated) { currentInput = "0"; isEvaluated = false; cursorPos = null; animType = 'clear'; } 
                else if (cursorPos !== null) {
                    if (cursorPos > 0) {
                        currentInput = currentInput.slice(0, cursorPos - 1) + currentInput.slice(cursorPos);
                        cursorPos--;
                        if (currentInput === "" || currentInput === "-") { currentInput = "0"; cursorPos = null; animType = 'clear'; }
                        else animType = 'delete';
                    }
                } else {
                    currentInput = currentInput.slice(0, -1);
                    if (currentInput === "" || currentInput === "-") { currentInput = "0"; animType = 'clear'; } 
                    else animType = 'delete';
                }
            } else if (funcName === 'inputParenthesis') {
                if (isEvaluated) { currentInput = "("; isEvaluated = false; cursorPos = null; }
                else {
                    if (currentInput.endsWith('.')) {
                        currentInput = currentInput.slice(0, -1);
                    }
                    const openCount = (currentInput.match(/\(/g) || []).length;
                    const closeCount = (currentInput.match(/\)/g) || []).length;
                    const lastChar = currentInput.slice(-1);

                    if (openCount > closeCount && !['+', '-', '×', '÷', '('].includes(lastChar)) {
                        currentInput += ")";
                    } else {
                        if (/[0-9\)\%]/.test(lastChar) && !/\blog_[0-9.]+$/.test(currentInput)) {
                            currentInput += "×(";
                        } else {
                            if (currentInput === "0") currentInput = "(";
                            else currentInput += "(";
                        }
                    }
                    if (cursorPos !== null) cursorPos = currentInput.length;
                }
                animType = 'append';
            } else if (funcName === 'toggleSign') {
                if (isEvaluated) {
                    if (currentInput.startsWith('-')) currentInput = currentInput.slice(1);
                    else if (currentInput !== "0") currentInput = '-' + currentInput;
                } else {
                    if (currentInput === "0") currentInput = "-";
                    else if (currentInput === "-") currentInput = "0";
                    else if (currentInput.startsWith('-') && !/[\+\-\×\÷]/.test(currentInput.slice(1))) {
                        currentInput = currentInput.slice(1);
                    } else {
                        currentInput = '-(' + currentInput + ')';
                    }
                }
                cursorPos = null;
                animType = 'append';
            } else if (funcName === 'applyTaxAdd') {
                try {
                    let val = safeEvaluate(autoCloseParentheses(currentInput));
                    if (math.isBigNumber(val) && val.isFinite()) {
                        const tax = customTaxRates[currentFrom] || 0;
                        const taxMultiplier = math.add(1, math.divide(tax, 100));
                        val = math.multiply(val, taxMultiplier);
                        currentInput = resultToInputString(val);
                        isEvaluated = true;
                        cursorPos = null;
                        animType = 'append';
                        showToastMsg(`+${tax}% TAX`);
                    }
                } catch(e) {}
            } else if (funcName === 'applyTaxSub') {
                try {
                    let val = safeEvaluate(autoCloseParentheses(currentInput));
                    if (math.isBigNumber(val) && val.isFinite()) {
                        const tax = customTaxRates[currentFrom] || 0;
                        const taxMultiplier = math.add(1, math.divide(tax, 100));
                        val = math.divide(val, taxMultiplier);
                        currentInput = resultToInputString(val);
                        isEvaluated = true;
                        cursorPos = null;
                        animType = 'append';
                        showToastMsg(`-${tax}% TAX`);
                    }
                } catch(e) {}
            } else if (funcName === 'applyDiscount') {
                if (isEvaluated) isEvaluated = false;
                const mulMatch = currentInput.match(/^(.+?)[\*×](\d+(?:\.\d+)?)$/);
                if (mulMatch) {
                    currentInput = `(${mulMatch[1]})-((${mulMatch[1]})*(${mulMatch[2]}/100))`;
                } else {
                    currentInput += "%";
                }
                if (cursorPos !== null) cursorPos = currentInput.length;
                animType = 'append';
            } else if (funcName === 'inputLogBase') {
                if (isEvaluated || currentInput === "0") {
                    currentInput = "log_()";
                    isEvaluated = false;
                } else {
                    const lastChar = currentInput.slice(-1);
                    if (/[0-9\)]/.test(lastChar)) currentInput += "×log_()";
                    else currentInput += "log_()";
                }
                cursorPos = currentInput.length - 2;
                animType = 'append';
            } else if (funcName === 'inputFunction') {
                if (isEvaluated) {
                    currentInput = param + currentInput + ")";
                    isEvaluated = false;
                } else {
                    if (currentInput === "0") currentInput = param;
                    else {
                        const lastChar = currentInput.slice(-1);
                        if (/[0-9\)]/.test(lastChar)) currentInput += "×" + param;
                        else currentInput += param;
                    }
                }
                cursorPos = null;
                animType = 'append';
            } else if (funcName === 'inputConstant') {
                if (isEvaluated || currentInput === "0") {
                    currentInput = param;
                    isEvaluated = false;
                } else {
                    const lastChar = currentInput.slice(-1);
                    if (/[0-9\)]/.test(lastChar)) currentInput += "×" + param;
                    else currentInput += param;
                }
                cursorPos = null;
                animType = 'append';
            } else if (funcName === 'inputPower') {
                if (isEvaluated) isEvaluated = false;
                currentInput += param;
                if (cursorPos !== null) cursorPos = currentInput.length;
                animType = 'append';
            } else if (funcName === 'inputReciprocal') {
                if (isEvaluated) {
                    currentInput = "1/(" + currentInput + ")";
                    isEvaluated = false;
                } else {
                    if (currentInput === "0") currentInput = "1/(";
                    else {
                        const lastChar = currentInput.slice(-1);
                        if (/[0-9\)]/.test(lastChar)) currentInput = "1/(" + currentInput + ")";
                        else currentInput += "1/(";
                    }
                }
                cursorPos = null;
                animType = 'append';
            } else if (funcName === 'memoryClear') {
                CalcStore.set('memoryValue', 0, { force: true });
                showToastMsg(I18N[currentLang].toastMemCleared);
            } else if (funcName === 'memoryRecall') {
                if (memoryValue === 0) {
                    showToastMsg(I18N[currentLang].toastNoMem);
                } else {
                    const mStr = formatNumber(memoryValue).replace(/,/g, '');
                    if (isEvaluated || currentInput === "0") {
                        currentInput = mStr;
                        isEvaluated = false;
                    } else {
                        currentInput += mStr;
                    }
                    cursorPos = null;
                    animType = 'append';
                }
            } else if (funcName === 'memoryAdd') {
                try {
                    let val = safeEvaluate(autoCloseParentheses(currentInput));
                    if (math.isBigNumber(val) && val.isFinite()) {
                        CalcStore.set('memoryValue', math.add(math.bignumber(memoryValue || 0), val), { force: true });
                        showToastMsg(I18N[currentLang].toastMemStored);
                    }
                } catch(e) {}
            } else if (funcName === 'memorySub') {
                try {
                    let val = safeEvaluate(autoCloseParentheses(currentInput));
                    if (math.isBigNumber(val) && val.isFinite()) {
                        CalcStore.set('memoryValue', math.subtract(math.bignumber(memoryValue || 0), val), { force: true });
                        showToastMsg(I18N[currentLang].toastMemStored);
                    }
                } catch(e) {}
            } else if (funcName === 'memoryStore') {
                try {
                    let val = safeEvaluate(autoCloseParentheses(currentInput));
                    if (math.isBigNumber(val) && val.isFinite()) {
                        CalcStore.set('memoryValue', val, { force: true });
                        showToastMsg(I18N[currentLang].toastMemStored);
                    }
                } catch(e) {}
            } else if (funcName === 'inputAns') {
                if (calcHistory.length > 0) {
                    currentInput = calcHistory[0].result.toString();
                    isEvaluated = true;
                    cursorPos = null;
                    animType = 'append';
                }
            } else if (funcName === 'inputRand') {
                currentInput = (Math.random()).toFixed(4);
                isEvaluated = true;
                cursorPos = null;
                animType = 'append';
            } else if (funcName === 'copyResult') {
                const copyVal = isEvaluated ? document.getElementById('result-screen').textContent.replace(/,/g, '') : currentInput;
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    navigator.clipboard.writeText(copyVal);
                }
                showToastMsg(I18N[currentLang].toastResultCopied);
            } else if (funcName === 'blank') {
                // Blank spacer key - does nothing
            } else if (funcName === 'travelToTwd') {
                try {
                    const val = safeEvaluate(autoCloseParentheses(currentInput));
                    if (math.isBigNumber(val) && val.isFinite()) {
                        const fromRate = rates[currentFrom] || 1;
                        const twdRate = rates['TWD'] || 1;
                        const twdVal = math.multiply(math.divide(val, fromRate), twdRate);
                        const origFormatted = formatNumber(val);
                        if (currentTo !== 'TWD') {
                            selectCurrency('to', 'TWD', flags['TWD']);
                        }
                        currentInput = resultToInputString(twdVal);
                        isEvaluated = true;
                        cursorPos = null;
                        animType = 'append';
                        if (DOM.formulaScreen) {
                            DOM.formulaScreen.textContent = `${origFormatted} ${currentFrom} → TWD`;
                        }
                        const msgTpl = (I18N[currentLang] && I18N[currentLang].travelToTwdToast) || 'Converted to {amount} TWD';
                        showToastMsg(`🇹🇼 ${msgTpl.replace('{amount}', formatNumber(twdVal))}`);
                    }
                } catch (e) {}
            } else if (funcName === 'travelTip10') {
                try {
                    const val = safeEvaluate(autoCloseParentheses(currentInput));
                    if (math.isBigNumber(val) && val.isFinite()) {
                        const tipped = math.multiply(val, 1.1);
                        const origFormatted = formatNumber(val);
                        currentInput = resultToInputString(tipped);
                        isEvaluated = true;
                        cursorPos = null;
                        animType = 'append';
                        if (DOM.formulaScreen) {
                            DOM.formulaScreen.textContent = `${origFormatted} + 10% =`;
                        }
                        showToastMsg((I18N[currentLang] && I18N[currentLang].travelTip10Toast) || '+10% Service Charge');
                    }
                } catch (e) {}
            } else if (funcName === 'travelSplitN') {
                if (typeof window.openTravelSplitPopover === 'function') {
                    window.openTravelSplitPopover();
                }
                return;
            } else if (funcName === 'inputVarX' || funcName === 'inputVarY') {
                const v = funcName === 'inputVarY' ? 'y' : 'x';
                if (isEvaluated || currentInput === '0') {
                    currentInput = v;
                    isEvaluated = false;
                } else {
                    const lastChar = currentInput.slice(-1);
                    if (/[0-9\)]/.test(lastChar)) currentInput += '×' + v;
                    else currentInput += v;
                }
                cursorPos = null;
                animType = 'append';
            } else if (funcName === 'evaluateExpr') {
                if (activeMode === 'research' && /[xX]/.test(currentInput) && window.GraphCalc) {
                    window.GraphCalc.plotExpression(currentInput);
                    if (DOM.formulaScreen) {
                        DOM.formulaScreen.textContent = `f(x) = ${currentInput}`;
                    }
                    showToastMsg(`📐 f(x) = ${currentInput}`);
                    return;
                }
                /* 🔥 真·FLIP 動態像素感應超絲滑對調動畫 */
                try {
                    currentInput = autoCloseParentheses(currentInput);
                    let res = safeEvaluate(currentInput);
                    
                    if (!math.isBigNumber(res) || !res.isFinite()) {
                        throw new Error("Invalid output");
                    }

                    const resultStr = resultToInputString(res);
                    cursorPos = null;

                    // 紀錄歷史 (含記帳分類與換算資料)
                    calcHistory.unshift({
                        formula: currentInput,
                        result: resultStr,
                        category: 'business',
                        timestamp: new Date().toISOString(),
                        currencyFrom: currentFrom,
                        currencyTo: currentTo,
                        convertedResult: lastValidConvertedValue,
                        isTaxExcluded: isTaxExcluded,
                        taxRate: customTaxRates[currentFrom] || 0
                    });
                    trimHistory(500);
                    saveHistoryStorage();
                    updateHistoryButtonUI();
                    showCategoryBubble();

                    // 1. [First] 擷取動畫前 DOM 座標
                    const formulaScreen = document.getElementById('formula-screen');
                    const resultScreen = document.getElementById('result-screen');
                    const fRect1 = formulaScreen.getBoundingClientRect();
                    const rRect1 = resultScreen.getBoundingClientRect();

                    // 2. [State Change] 立即更新 DOM 與文字狀態
                    const oldFormulaText = currentInput;
                    currentInput = resultStr;
                    isEvaluated = true;
                    formulaScreen.textContent = oldFormulaText + " =";
                    updateDisplay();

                    // 3. [Last] 擷取新 DOM 座標
                    const fRect2 = formulaScreen.getBoundingClientRect();
                    const rRect2 = resultScreen.getBoundingClientRect();

                    // 4. [Invert] 計算動態精準相對 Y 軸像素位移
                    const fOffset = rRect1.top - fRect2.top;
                    const rOffset = fRect1.top - rRect2.top;

                    // 5. [Play] 採用 120Hz 原生 WAAPI 補幀動畫 (GPU 3D 合成)
                    const duration = 280;
                    const easing = 'cubic-bezier(0.16, 1, 0.3, 1)';

                    formulaScreen.animate([
                        { transform: `translate3d(0, ${fOffset}px, 0) scale(1.1)`, opacity: 0.9 },
                        { transform: 'translate3d(0, 0, 0) scale(1)', opacity: 0.5 }
                    ], { duration, easing, fill: 'none' });

                    resultScreen.animate([
                        { transform: `translate3d(0, ${rOffset}px, 0) scale(0.85)`, opacity: 0.6 },
                        { transform: 'translate3d(0, 0, 0) scale(1)', opacity: 1 }
                    ], { duration, easing, fill: 'none' });

                    return;
                } catch(err) {
                    const errorMsg = getDetailedErrorMsg(currentInput, err);
                    document.getElementById('formula-screen').textContent = errorMsg;
                    triggerErrorFeedback(errorMsg);
                }
            }
            updateDisplay(animType);
        });
    }

    let inactivityTimer = null;
    let capsuleAnimating = false;
    let activeCapsuleAnim = null;
    const CAPSULE_ANIM_MS = 380;
    const CAPSULE_EASING = 'cubic-bezier(0.32, 0.72, 0, 1)';

    function prefersReducedMotion() {
        return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    function finishCapsuleAnimation(headerArea, capsule) {
        capsule.style.transform = '';
        headerArea.classList.remove('is-animating', 'is-expanding', 'is-collapsing');
        capsuleAnimating = false;
        fitCurrencyLabels();
    }

    function setCapsuleCollapsed(collapsed, options = {}) {
        const { animate = true } = options;
        const headerArea = document.getElementById('header-area');
        const capsule = document.getElementById('top-capsule');
        if (!headerArea || !capsule) return;

        if (activeCapsuleAnim) {
            activeCapsuleAnim.cancel();
            activeCapsuleAnim = null;
        }

        const isCollapsed = headerArea.classList.contains('collapsed');
        if (isCollapsed === collapsed) return;

        if (!animate || prefersReducedMotion()) {
            headerArea.classList.toggle('collapsed', collapsed);
            headerArea.classList.remove('is-animating', 'is-expanding', 'is-collapsing');
            capsuleAnimating = false;
            fitCurrencyLabels();
            return;
        }

        capsuleAnimating = true;
        headerArea.classList.add('is-animating');

        const first = capsule.getBoundingClientRect();

        if (collapsed) {
            headerArea.classList.add('is-collapsing');
            headerArea.classList.add('collapsed');
        } else {
            headerArea.classList.remove('collapsed');
            headerArea.classList.add('is-expanding');
        }

        const last = capsule.getBoundingClientRect();

        const animation = capsule.animate([
            { width: `${first.width}px`, minWidth: '0px' },
            { width: `${last.width}px`, minWidth: '0px' }
        ], { duration: CAPSULE_ANIM_MS, easing: CAPSULE_EASING, fill: 'backwards' });

        // 內容淡入,避免文字突然切換
        Array.from(capsule.children).forEach(child => {
            child.animate([
                { opacity: 0 },
                { opacity: 1 }
            ], { duration: CAPSULE_ANIM_MS * 0.6, delay: CAPSULE_ANIM_MS * 0.25, easing: 'ease-out', fill: 'backwards' });
        });

        activeCapsuleAnim = animation;

        const onFinish = () => {
            if (activeCapsuleAnim === animation) {
                activeCapsuleAnim = null;
            }
            finishCapsuleAnimation(headerArea, capsule);
        };

        animation.onfinish = onFinish;
        animation.oncancel = onFinish;
    }

    function resetInactivityTimer() {
        if (inactivityTimer) clearTimeout(inactivityTimer);
        
        const headerArea = document.getElementById('header-area');
        if (!headerArea || headerArea.classList.contains('collapsed')) return;

        // 如果算式正在輸入中（尚未按下等於且不為0），或者選單/下拉選單是打開的，不要自動縮回
        const isFormulaActive = (currentInput !== "0" && !isEvaluated);
        const isAnyMenuOpen = document.querySelector('.overlay-menu.show') || 
                             document.querySelector('.dropdown-options.show');
        
        if (isFormulaActive || isAnyMenuOpen) return;

        inactivityTimer = setTimeout(() => {
            setCapsuleCollapsed(true);
        }, 15000); // 延長至 15 秒比較人性化
    }

    function updateMenuOpenState() {
        const anyMenuOpen = !!document.querySelector('.overlay-menu.show');
        const phoneContainer = document.querySelector('.phone-container');
        if (phoneContainer) {
            phoneContainer.classList.toggle('menu-open', anyMenuOpen);
        }
        resetInactivityTimer();
    }

    function checkSameCurrency() {
        const headerArea = document.getElementById('header-area');
        const phoneContainer = document.querySelector('.phone-container');
        if (!headerArea || !phoneContainer) return;
        if (currentFrom === currentTo) {
            headerArea.classList.add('same-currency');
            phoneContainer.classList.add('same-currency');
        } else {
            headerArea.classList.remove('same-currency');
            phoneContainer.classList.remove('same-currency');
        }
    }

    function updateDropdownBackdrop() {
        const hasOpenDropdown = !!(document.getElementById('options-from')?.classList.contains('show') || 
                                   document.getElementById('options-to')?.classList.contains('show'));
        const backdrop = document.getElementById('dropdown-backdrop');
        const phoneContainer = document.querySelector('.phone-container');
        const headerArea = document.getElementById('header-area');
        if (backdrop) backdrop.classList.toggle('show', hasOpenDropdown);
        if (phoneContainer) phoneContainer.classList.toggle('dropdown-open', hasOpenDropdown);
        if (headerArea) headerArea.classList.toggle('has-dropdown-open', hasOpenDropdown);
    }

    const toggleDropdown = throttle(function(type, event) {
        if (event) event.stopPropagation();
        triggerVibration();
        if (document.activeElement) document.activeElement.blur();
        const options = document.getElementById(`options-${type}`);
        const otherType = type === 'from' ? 'to' : 'from';
        document.getElementById(`options-${otherType}`).classList.remove('show');
        options.classList.toggle('show');
        updateDropdownBackdrop();
    }, 250);

    function fitCurrencyLabels() {
        const h = document.getElementById('header-area');
        if (!h || h.classList.contains('collapsed')) return;
        ['from', 'to'].forEach(t => {
            const l = document.getElementById(`label-${t}`);
            if (!l) return;
            const was = l.classList.contains('label-hidden');
            l.style.transition = 'none';
            l.classList.remove('label-hidden');
            const hide = l.scrollWidth > l.clientWidth + 1;
            l.classList.toggle('label-hidden', was);
            void l.offsetWidth;
            l.style.transition = '';
            if (hide !== was) l.classList.toggle('label-hidden', hide);
        });
    }

    function selectCurrency(type, code, flag) {
        triggerVibration();
        if (type === 'from') {
            currentFrom = code;
            localStorage.setItem(KEY_CURRENCY_FROM, code);
        } else {
            currentTo = code;
            localStorage.setItem(KEY_CURRENCY_TO, code);
        }

        const codeText = (I18N[currentLang].currencies && I18N[currentLang].currencies[code]) ? I18N[currentLang].currencies[code] : code;
        document.getElementById(`trigger-${type}`).innerHTML = 
            `<img src="./flags/${flag}.svg" class="flag-img" alt="${code}"> <span id="label-${type}">${codeText}</span> <span class="arrow-down">▼</span>`;

        document.getElementById(`options-${type}`).classList.remove('show');
        updateDropdownBackdrop();
        checkSameCurrency();
        updateDisplay();
        fitCurrencyLabels();
    }

    const swapCurrencies = throttle(function() {
        triggerVibration();
        const temp = currentFrom;
        currentFrom = currentTo;
        currentTo = temp;
        selectCurrency('from', currentFrom, flags[currentFrom]);
        selectCurrency('to', currentTo, flags[currentTo]);
    }, 350);

    const toggleTaxMode = throttle(function() {
        triggerVibration();
        isTaxExcluded = !isTaxExcluded;
        localStorage.setItem(KEY_TAX_EXCLUDED, isTaxExcluded ? 'true' : 'false');

        updateTaxBadgeUI();

        const convertedScreen = document.getElementById('converted-screen');
        convertedScreen.classList.remove('anim-eval');
        requestAnimationFrame(() => {
            convertedScreen.classList.add('anim-eval');
        });
        
        updateDisplay();
    }, 300);

    function updateTaxBadgeUI() {
        const btn = document.getElementById('tax-btn');
        if (isTaxExcluded) {
            btn.classList.add('tax-excluded');
            btn.textContent = I18N[currentLang].taxBadgeEx;
        } else {
            btn.classList.remove('tax-excluded');
            btn.textContent = I18N[currentLang].taxBadgeIn;
        }
    }

    const toggleMenu = throttle(function(menuType, event) {
        triggerVibration();
        if (document.activeElement) document.activeElement.blur();
        const menuId = menuType.endsWith('-menu') ? menuType : `${menuType}-menu`;
        const pureType = menuType.replace(/-menu$/, '');
        const menu = document.getElementById(menuId);
        const buttonEl = document.getElementById(`btn-${pureType}`) || document.getElementById(`btn-${menuType}`);
        
        if (!menu) return;

        document.getElementById('options-from')?.classList.remove('show');
        document.getElementById('options-to')?.classList.remove('show');
        updateDropdownBackdrop();

        clearMenuTimer(menuId);

        if (buttonEl) {
            const containerRect = document.querySelector('.phone-container').getBoundingClientRect();
            const btnRect = buttonEl.getBoundingClientRect();
            
            const x = (btnRect.left + btnRect.width / 2) - containerRect.left;
            const y = (btnRect.top + btnRect.height / 2) - containerRect.top;
            
            menu.style.setProperty('--origin-x', `${x}px`);
            menu.style.setProperty('--origin-y', `${y}px`);
        }

        if (menuType === 'history') renderHistory();
        if (menuType === 'settings') setTimeout(updateGliders, 50);

        if (menuType === 'settings') {
            ['keyboard-settings-menu', 'style-settings-menu', 'tax-settings-menu', 'rate-settings-menu', 'ai-scan-settings-menu', 'excel-settings-menu'].forEach(subId => {
                const subMenu = document.getElementById(subId);
                if (subMenu && subMenu.classList.contains('show')) {
                    clearMenuTimer(subId);
                    subMenu.classList.remove('show');
                    subMenu.style.animation = 'none';
                }
            });
        }

        const animDuration = 180;
        const animCurve = `${animDuration}ms cubic-bezier(0.16, 1, 0.3, 1) forwards`;

        if (menu.classList.contains('show')) {
            if (pureType === 'ai-scan' && typeof window.stopWebcam === 'function') {
                window.stopWebcam();
            }
            menu.style.animation = `menuClose ${animCurve}`;
            menuTimers[menuId] = setTimeout(() => {
                menu.classList.remove('show');
                menu.style.animation = 'none';
                delete menuTimers[menuId];
                updateMenuOpenState();
            }, animDuration);
        } else {
            menu.scrollTop = 0;
            const sBox = menu.querySelector('.setting-box');
            if (sBox) sBox.scrollTop = 0;
            menu.classList.add('show');
            updateMenuOpenState();
            if (pureType === 'ai-scan') {
                if (typeof window.fetchGpsLocation === 'function') {
                    window.fetchGpsLocation();
                }
                if (typeof window.checkAndShowKeyIntroModal === 'function') {
                    window.checkAndShowKeyIntroModal();
                }
            }
            menu.style.animation = `menuOpen ${animCurve}`;
            menuTimers[menuId] = setTimeout(() => {
                menu.style.animation = 'none';
                delete menuTimers[menuId];
            }, animDuration);
        }
    }, 180);

    const navigateSubMenu = throttle(function(fromId, toId, direction) {
        triggerVibration();
        if (document.activeElement) document.activeElement.blur();
        const fromMenu = document.getElementById(fromId);
        const toMenu = document.getElementById(toId);
        if (!fromMenu || !toMenu) return;

        clearMenuTimer(fromId);
        clearMenuTimer(toId);
        toMenu.scrollTop = 0;
        const toBox = toMenu.querySelector('.setting-box');
        if (toBox) toBox.scrollTop = 0;

        const duration = 180;
        const curve = `${duration}ms cubic-bezier(0.16, 1, 0.3, 1) forwards`;

        if (direction === 'forward') {
            fromMenu.style.animation = `slideLeftOut ${curve}`;
            toMenu.classList.add('show');
            toMenu.style.animation = `slideLeftIn ${curve}`;
            menuTimers[fromId] = setTimeout(() => {
                fromMenu.classList.remove('show');
                fromMenu.style.animation = 'none';
                delete menuTimers[fromId];
            }, duration);
            menuTimers[toId] = setTimeout(() => {
                toMenu.style.animation = 'none';
                delete menuTimers[toId];
            }, duration);
        } else {
            fromMenu.style.animation = `slideRightOut ${curve}`;
            toMenu.classList.add('show');
            toMenu.style.animation = `slideRightIn ${curve}`;
            menuTimers[fromId] = setTimeout(() => {
                fromMenu.classList.remove('show');
                fromMenu.style.animation = 'none';
                delete menuTimers[fromId];
            }, duration);
            menuTimers[toId] = setTimeout(() => {
                toMenu.style.animation = 'none';
                delete menuTimers[toId];
            }, duration);
        }
    }, 180);

    function updateHistoryButtonUI() {
        const btn = document.getElementById('btn-history');
        if (!btn) return;
        if (calcHistory && calcHistory.length > 0) {
            btn.classList.add('has-history');
        } else {
            btn.classList.remove('has-history');
        }
    }

    /* ─── 記帳類別系統與即時分類氣泡 (Bookkeeping & Category System) ─── */
    let categoryBubbleTimer = null;

    const CATEGORY_MAP = {
        food: { emoji: '🍜', i18nKey: 'catFood', defaultZh: '食', defaultEn: 'Food' },
        shopping: { emoji: '🛍️', i18nKey: 'catShopping', defaultZh: '購物', defaultEn: 'Shopping' },
        transport: { emoji: '🚗', i18nKey: 'catTransport', defaultZh: '行', defaultEn: 'Transport' },
        other: { emoji: '🏷️', i18nKey: 'catOther', defaultZh: '其他', defaultEn: 'Other' },
        business: { emoji: '💼', i18nKey: 'catBusiness', defaultZh: '商務', defaultEn: 'Business' }
    };

    /* 🏷️ 長按快速設定稅率 (Casio SET Mode) */
    function openQuickTaxModal(currCode) {
        triggerVibration(false);
        const code = currCode || currentFrom;
        const modal = document.getElementById('quick-tax-modal');
        const flagImg = document.getElementById('quick-tax-flag');
        const codeSpan = document.getElementById('quick-tax-code');
        const input = document.getElementById('quick-tax-input');

        if (!modal) return;
        if (flagImg) flagImg.src = `./flags/${flags[code] || 'tw'}.svg`;
        if (codeSpan) codeSpan.textContent = code;
        if (input) {
            input.value = customTaxRates[code] !== undefined ? customTaxRates[code] : 0;
            setTimeout(() => { input.focus(); input.select(); }, 150);
        }
        modal.classList.add('show');
    }

    function closeQuickTaxModal() {
        triggerVibration(false);
        const modal = document.getElementById('quick-tax-modal');
        if (modal) modal.classList.remove('show');
    }

    function saveQuickTaxModal() {
        triggerVibration(false);
        const code = document.getElementById('quick-tax-code').textContent || currentFrom;
        const input = document.getElementById('quick-tax-input');
        const rateVal = input ? parseFloat(input.value) : (customTaxRates[code] || 0);
        const newRate = isNaN(rateVal) ? 0 : Math.max(0, rateVal);

        customTaxRates[code] = newRate;
        localStorage.setItem(KEY_TAX_RATES, JSON.stringify(customTaxRates));

        const taxInputEl = document.getElementById(`tax-input-${code}`);
        if (taxInputEl) taxInputEl.value = newRate;

        closeQuickTaxModal();
        const msg = (I18N[currentLang].toastTaxSaved || "{curr} TAX: {rate}% SAVED!").replace('{curr}', code).replace('{rate}', newRate);
        showToastMsg(msg);

        calculateExchange();
        updateDisplay();
    }

    function getCategoryEmoji(cat) {
        return (CATEGORY_MAP[cat] || CATEGORY_MAP.other).emoji;
    }

    function getCategoryName(cat) {
        const item = CATEGORY_MAP[cat] || CATEGORY_MAP.other;
        return (I18N[currentLang] && I18N[currentLang][item.i18nKey]) || item.defaultZh;
    }

    function showCategoryBubble() {
        if (!isCategoryBubbleEnabled) return;
        const bubble = document.getElementById('category-bubble');
        const headerArea = document.getElementById('header-area');
        if (!bubble) return;
        if (categoryBubbleTimer) {
            clearTimeout(categoryBubbleTimer);
            categoryBubbleTimer = null;
        }

        const currentCat = (calcHistory.length > 0 && calcHistory[0].category) || 'business';
        bubble.querySelectorAll('.cat-chip').forEach(chip => {
            chip.classList.toggle('active', chip.dataset.cat === currentCat);
        });

        bubble.classList.add('show');
        if (headerArea) headerArea.classList.add('bubble-active');
        categoryBubbleTimer = setTimeout(() => {
            hideCategoryBubble();
        }, 4500);
    }

    function hideCategoryBubble() {
        const bubble = document.getElementById('category-bubble');
        const headerArea = document.getElementById('header-area');
        if (categoryBubbleTimer) {
            clearTimeout(categoryBubbleTimer);
            categoryBubbleTimer = null;
        }
        if (bubble) {
            bubble.classList.remove('show');
        }
        if (headerArea) {
            headerArea.classList.remove('bubble-active');
        }
    }

    function setLatestHistoryCategory(catKey) {
        triggerVibration(false);
        if (calcHistory.length === 0) return;
        calcHistory[0].category = catKey;
        saveHistoryStorage();
        
        const bubble = document.getElementById('category-bubble');
        if (bubble) {
            bubble.querySelectorAll('.cat-chip').forEach(chip => {
                chip.classList.toggle('active', chip.dataset.cat === catKey);
            });
        }
        const catStr = `${getCategoryEmoji(catKey)} ${getCategoryName(catKey)}`;
        showToastMsg((I18N[currentLang].toastCategoryTagged || "Category: {cat}").replace('{cat}', catStr));
        setTimeout(() => {
            hideCategoryBubble();
        }, 320);
    }

    let currentHistoryMode = 'accounting'; // 'accounting' (含所有非商務分類) | 'business' (僅商務分類)

    function updateCategorySummaryVisibility() {
        const summaryCard = document.getElementById('history-summary-card');
        if (summaryCard) {
            summaryCard.classList.toggle('hidden', !isCategoryBubbleEnabled);
        }
    }

    function renderHistory() {
        updateHistoryButtonUI();
        updateCategorySummaryVisibility();
        const container = document.getElementById('history-container');
        const todayAmountEl = document.getElementById('history-today-amount');
        const totalCountEl = document.getElementById('history-total-count');
        const summaryTitleEl = document.getElementById('history-summary-title');

        if (summaryTitleEl) {
            summaryTitleEl.textContent = currentHistoryMode === 'accounting'
                ? (currentLang === 'zh' ? '今日記帳總計' : "TODAY'S EXPENSE")
                : (currentLang === 'zh' ? '今日商務總額' : "TODAY'S BIZ TOTAL");
        }

        if (!calcHistory || calcHistory.length === 0) {
            if (todayAmountEl) todayAmountEl.textContent = `0.00 ${currentFrom}`;
            if (totalCountEl) totalCountEl.textContent = (I18N[currentLang].historyListCount || "{count} records").replace('{count}', '0');
            container.innerHTML = `<div class="empty-history">${I18N[currentLang].noHistory}</div>`;
            return;
        }

        // 依據當前選取的歷史模式進行篩選
        // 記帳模式：包含除 'business' 以外的所有記帳分類 (food, shopping, transport, other)
        // 商務模式：僅包含 'business' 分類
        const filteredHistory = calcHistory.map((item, originalIndex) => ({ ...item, originalIndex })).filter(item => {
            const cat = item.category || 'business';
            if (currentHistoryMode === 'accounting') {
                return cat !== 'business';
            } else {
                return cat === 'business';
            }
        });

        // 計算今日總金額（依目標幣別自動換算，並以交易日期 item.timestamp 為主）
        const todayStr = new Date().toDateString();
        const summaryCurr = (currentHistoryMode === 'accounting') ? (currentTo || 'TWD') : (currentFrom || 'TWD');
        let todayTotal = 0;
        filteredHistory.forEach(item => {
            const refDate = item.timestamp || item.addedAt;
            const itemDateStr = refDate ? new Date(refDate).toDateString() : todayStr;
            if (itemDateStr === todayStr) {
                const resVal = typeof item.result === 'number' ? item.result : parseFloat(String(item.result).replace(/,/g, '')) || 0;
                const converted = convertHistoryAmount(resVal, item.currencyFrom || currentFrom, summaryCurr);
                todayTotal += isNaN(converted) ? 0 : converted;
            }
        });

        if (todayAmountEl) todayAmountEl.textContent = `${formatNumber(Number(todayTotal.toFixed(decimals)))} ${summaryCurr}`;
        if (totalCountEl) totalCountEl.textContent = (I18N[currentLang].historyListCount || "{count} records").replace('{count}', filteredHistory.length);

        if (filteredHistory.length === 0) {
            const emptyMsg = currentHistoryMode === 'accounting' 
                ? (currentLang === 'zh' ? '無記帳紀錄' : 'NO ACCOUNTING RECORDS')
                : (currentLang === 'zh' ? '無商務紀錄' : 'NO BUSINESS RECORDS');
            container.innerHTML = `<div class="empty-history">${emptyMsg}</div>`;
            return;
        }

        container.innerHTML = filteredHistory.map((item) => {
            const index = item.originalIndex;
            const cat = item.category || 'business';
            const catEmoji = getCategoryEmoji(cat);
            const catName = getCategoryName(cat);
            const timeStr = item.timestamp ? new Date(item.timestamp).toLocaleString(currentLang === 'zh' ? 'zh-TW' : 'en-US', {
                year: 'numeric',
                month: 'numeric',
                day: 'numeric',
                hour: 'numeric',
                minute: '2-digit',
                second: '2-digit'
            }) : '';
            const currFrom = item.currencyFrom || currentFrom;
            const currTo = item.currencyTo || currentTo;
            const convertedText = (item.convertedResult !== undefined && currFrom !== currTo) 
                ? `≈ ${Number(item.convertedResult).toFixed(decimals)} ${I18N[currentLang].currShort[currTo] || currTo}` 
                : '';

            const hasSubItems = Array.isArray(item.items) && item.items.length > 0;
            const subItemsHtml = hasSubItems ? `
                <div class="h-sub-items-btn" data-toggle-index="${index}">
                    <span class="h-toggle-text">${(I18N[currentLang].toggleDetails || '👇 查看商品細項')}</span>
                </div>
                <div class="h-sub-items-wrap" id="h-sub-items-${index}">
                    <div class="h-sub-items-table">
                        ${item.items.map(sub => {
                            const subForeign = sub.nameForeign && sub.nameForeign !== sub.name ? `<span class="h-sub-item-foreign">(${sub.nameForeign})</span>` : '';
                            const subPriceStr = sub.origCurrency && sub.origCurrency !== 'TWD' 
                                ? `${sub.origCurrency} ${sub.origPrice || sub.price}`
                                : `NT$ ${Math.round(sub.twdAmount || sub.price || 0)}`;
                            return `
                                <div class="h-sub-item-row">
                                    <div class="h-sub-item-name">${sub.name}${subForeign}</div>
                                    <div class="h-sub-item-qty">x${sub.count || 1}</div>
                                    <div class="h-sub-item-price">${subPriceStr}</div>
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>
            ` : '';

            return `
                <div class="history-item" data-index="${index}">
                    <div class="history-top-meta">
                        <span class="cat-badge cat-${cat}">${catEmoji} ${catName}</span>
                        <span class="history-time">${timeStr}</span>
                    </div>
                    <div class="h-formula">${item.formula}</div>
                    <div class="h-result-row">
                        <div class="h-result">= ${formatNumber(item.result)} <span style="font-size:12px;opacity:0.7">${currFrom}</span></div>
                        ${convertedText ? `<div class="h-converted">${convertedText}</div>` : ''}
                    </div>
                    ${subItemsHtml}
                </div>
            `;
        }).join('');

        container.querySelectorAll('.h-sub-items-btn').forEach(btn => {
            btn.addEventListener('pointerdown', (e) => e.stopPropagation());
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const idx = btn.getAttribute('data-toggle-index');
                const wrap = document.getElementById(`h-sub-items-${idx}`);
                const textSpan = btn.querySelector('.h-toggle-text');
                if (wrap) {
                    const isOpen = wrap.classList.contains('open');
                    wrap.classList.toggle('open', !isOpen);
                    btn.classList.toggle('expanded', !isOpen);
                    if (textSpan) {
                        textSpan.textContent = !isOpen
                            ? (I18N[currentLang].hideDetails || '👆 收起細項') 
                            : (I18N[currentLang].toggleDetails || '👇 查看商品細項');
                    }
                }
            });
        });
    }

    const openHistoryModal = throttle(function(index, event) {
        triggerVibration();
        activeHistoryItem = calcHistory[index];
        activeHistoryIndex = index;
        historyMenuEvent = event;

        const currentCat = activeHistoryItem.category || 'business';
        const picker = document.getElementById('modal-category-picker');
        if (picker) {
            picker.querySelectorAll('.modal-cat-chip').forEach(chip => {
                chip.classList.toggle('active', chip.dataset.cat === currentCat);
            });
        }

        document.getElementById('history-modal').classList.add('show');
    }, 300);

    function closeHistoryModal() {
        triggerVibration();
        document.getElementById('history-modal').classList.remove('show');
    }

    function changeHistoryItemCategory(catKey) {
        triggerVibration(false);
        if (activeHistoryIndex < 0 || !calcHistory[activeHistoryIndex]) return;
        calcHistory[activeHistoryIndex].category = catKey;
        activeHistoryItem.category = catKey;
        saveHistoryStorage();
        
        const picker = document.getElementById('modal-category-picker');
        if (picker) {
            picker.querySelectorAll('.modal-cat-chip').forEach(chip => {
                chip.classList.toggle('active', chip.dataset.cat === catKey);
            });
        }
        renderHistory();
        const catStr = `${getCategoryEmoji(catKey)} ${getCategoryName(catKey)}`;
        showToastMsg((I18N[currentLang].toastCategoryTagged || "Category: {cat}").replace('{cat}', catStr));
    }

    function applyHistoryOption(type) {
        triggerVibration();
        if (!activeHistoryItem) return;
        if (type === 'result') {
            currentInput = activeHistoryItem.result.toString();
            isEvaluated = true;
            document.getElementById('formula-screen').textContent = "";
        } else if (type === 'formula') {
            currentInput = activeHistoryItem.formula;
            isEvaluated = false;
            document.getElementById('formula-screen').textContent = "";
        } else if (type === 'delete-single') {
            if (activeHistoryIndex >= 0) {
                calcHistory.splice(activeHistoryIndex, 1);
                saveHistoryStorage();
                renderHistory();
            }
            document.getElementById('history-modal').classList.remove('show');
            return;
        }
        document.getElementById('history-modal').classList.remove('show');
        toggleMenu('history', historyMenuEvent);
        updateDisplay();
    }

    /* 動態懶載入 SheetJS XLSX 函式庫 */
    function ensureXlsxLoaded() {
        if (typeof XLSX !== 'undefined') return Promise.resolve();
        return new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = './xlsx.full.min.js';
            script.onload = resolve;
            script.onerror = () => reject(new Error('XLSX load failed'));
            document.head.appendChild(script);
        });
    }

    /* 📊 輸出為正規 Excel (.xlsx) 檔案 (支援樞紐分析與進階設定) */
    async function exportHistoryExcel() {
        triggerVibration(false);
        if (!calcHistory || calcHistory.length === 0) {
            showToastMsg(I18N[currentLang].noHistory || "NO HISTORY");
            return;
        }

        if (typeof XLSX === 'undefined') {
            try {
                await ensureXlsxLoaded();
            } catch (err) {
                showToastMsg("XLSX Library not loaded");
                return;
            }
        }

        // 1. 基礎篩選：排除商務計算 (business)
        let exportItems = calcHistory.filter(item => (item.category || 'business') !== 'business');

        // 2. 依據 excelExportConfig.categories 進行分類篩選
        const allowedCats = Array.isArray(excelExportConfig.categories) && excelExportConfig.categories.length > 0
            ? excelExportConfig.categories
            : ['food', 'shopping', 'transport', 'other'];
        exportItems = exportItems.filter(item => allowedCats.includes(item.category || 'other'));

        // 3. 依據 excelExportConfig.dateRange 進行時間範圍篩選
        const range = excelExportConfig.dateRange || 'all';
        if (range !== 'all') {
            const now = new Date();
            let startLimit = 0;
            if (range === 'today') {
                const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
                startLimit = todayStart;
            } else if (range === '7days') {
                startLimit = now.getTime() - (7 * 24 * 60 * 60 * 1000);
            } else if (range === '30days') {
                startLimit = now.getTime() - (30 * 24 * 60 * 60 * 1000);
            }
            if (startLimit > 0) {
                exportItems = exportItems.filter(item => {
                    const ts = item.timestamp ? new Date(item.timestamp).getTime() : 0;
                    return !isNaN(ts) && ts >= startLimit;
                });
            }
        }

        if (exportItems.length === 0) {
            showToastMsg(I18N[currentLang].toastNoExcelItems || "NO EXPENSE RECORDS (BUSINESS EXCLUDED)");
            return;
        }

        try {
            const detailSheetName = (excelExportConfig.sheetName && excelExportConfig.sheetName.trim()) 
                || (I18N[currentLang].excelDetailSheet || "記帳明細");

            // 📋 1. 展平或合併發票明細（依據 excelExportConfig.flattenSubItems）
            const flatDetailItems = [];
            let detailIndex = 1;
            const shouldFlatten = excelExportConfig.flattenSubItems !== false;

            exportItems.forEach(item => {
                if (shouldFlatten && Array.isArray(item.items) && item.items.length > 0) {
                    item.items.forEach(sub => {
                        const subCat = sub.category || item.category || 'shopping';
                        // 若子項分類被排除則略過
                        if (!allowedCats.includes(subCat)) return;

                        const subOrigPrice = Number(sub.origPrice || sub.price) || 0;
                        const subTwdAmount = sub.twdAmount !== undefined ? sub.twdAmount : Math.round(subOrigPrice * (sub.rateToTWD || item.rateToTWD || 1) * 100) / 100;
                        flatDetailItems.push({
                            idx: detailIndex++,
                            timestamp: item.timestamp,
                            category: subCat,
                            formula: sub.name || '商品細項',
                            nameForeign: sub.nameForeign || sub.name || '',
                            result: subOrigPrice,
                            currencyFrom: sub.origCurrency || item.currencyFrom || currentFrom,
                            convertedResult: subTwdAmount,
                            currencyTo: item.currencyTo || currentTo,
                            isTaxExcluded: item.isTaxExcluded
                        });
                    });
                } else {
                    const numResult = typeof item.result === 'number' ? item.result : parseFloat(String(item.result).replace(/,/g, '')) || 0;
                    const convResult = (item.convertedResult !== undefined && item.convertedResult !== '') ? parseFloat(item.convertedResult) : numResult;
                    flatDetailItems.push({
                        idx: detailIndex++,
                        timestamp: item.timestamp,
                        category: item.category || 'other',
                        formula: item.formula,
                        nameForeign: item.nameForeign || item.formula,
                        result: numResult,
                        currencyFrom: item.currencyFrom || currentFrom,
                        convertedResult: convResult,
                        currencyTo: item.currencyTo || currentTo,
                        isTaxExcluded: item.isTaxExcluded
                    });
                }
            });

            if (flatDetailItems.length === 0) {
                showToastMsg(I18N[currentLang].toastNoExcelItems || "NO EXPENSE RECORDS (BUSINESS EXCLUDED)");
                return;
            }

            // 判斷匯出清單中是否有外語/外幣發票（且使用者開啟了外文欄位開關）
            const hasForeignItems = (excelExportConfig.includeForeign !== false) && flatDetailItems.some(item => {
                const curr = item.currencyFrom;
                return (curr && curr !== 'TWD') || (item.nameForeign && item.nameForeign !== item.formula);
            });

            const showConverted = excelExportConfig.includeConverted !== false;
            const showTax = excelExportConfig.includeTax !== false;

            // 📋 建立自訂欄位標題
            const headers = [
                I18N[currentLang].excelColNo || "編號",
                I18N[currentLang].excelColDateTime || "日期時間",
                I18N[currentLang].excelColCategory || "分類",
                I18N[currentLang].excelColFormula || "項目/品名"
            ];

            if (hasForeignItems) {
                headers.push(I18N[currentLang].excelColForeignName || "外文品名");
                headers.push(I18N[currentLang].excelColTranslatedName || "中文翻譯");
            }

            headers.push(
                I18N[currentLang].excelColResult || "計算結果",
                I18N[currentLang].excelColCurrency || "原始幣別"
            );

            if (showConverted) {
                headers.push(
                    I18N[currentLang].excelColConverted || "換算金額",
                    I18N[currentLang].excelColTargetCurr || "目標幣別"
                );
            }

            if (showTax) {
                headers.push(I18N[currentLang].excelColTax || "稅率狀態");
            }

            const rows = flatDetailItems.map((item) => {
                const dt = item.timestamp ? new Date(item.timestamp).toLocaleString() : new Date().toLocaleString();
                const catName = `${getCategoryEmoji(item.category || 'other')} ${getCategoryName(item.category || 'other')}`;
                const numResult = item.result;
                const convResult = item.convertedResult !== undefined ? item.convertedResult : '';
                const taxMode = item.isTaxExcluded ? (I18N[currentLang].taxBadgeEx || "免稅") : (I18N[currentLang].taxBadgeIn || "含稅");
                const isForeign = (item.currencyFrom && item.currencyFrom !== 'TWD') && (item.nameForeign && item.nameForeign !== item.formula);

                const rowData = [
                    item.idx,
                    dt,
                    catName,
                    item.formula
                ];

                if (hasForeignItems) {
                    if (isForeign) {
                        rowData.push(item.nameForeign || item.formula);
                        rowData.push(item.formula);
                    } else {
                        rowData.push("");
                        rowData.push("");
                    }
                }

                rowData.push(
                    numResult,
                    item.currencyFrom || currentFrom
                );

                if (showConverted) {
                    rowData.push(
                        convResult,
                        item.currencyTo || currentTo
                    );
                }

                if (showTax) {
                    rowData.push(taxMode);
                }

                return rowData;
            });

            // 欄位英文字母轉換輔助工具 (0 -> 'A', 1 -> 'B', etc.)
            const toColLetter = (colIdx) => {
                let letter = '';
                let temp = colIdx + 1;
                while (temp > 0) {
                    let m = (temp - 1) % 26;
                    letter = String.fromCharCode(65 + m) + letter;
                    temp = Math.floor((temp - m) / 26);
                }
                return letter;
            };

            // 輔助函式：針對一組明細資料建構 Workbook 並匯出
            const generateAndExportWorkbook = async (itemsToExport, dateSuffix) => {
                const rows = itemsToExport.map((item, rowIdx) => {
                    const dt = item.timestamp ? new Date(item.timestamp).toLocaleString() : new Date().toLocaleString();
                    const catName = `${getCategoryEmoji(item.category || 'other')} ${getCategoryName(item.category || 'other')}`;
                    const numResult = item.result;
                    const convResult = item.convertedResult !== undefined ? item.convertedResult : '';
                    const taxMode = item.isTaxExcluded ? (I18N[currentLang].taxBadgeEx || "免稅") : (I18N[currentLang].taxBadgeIn || "含稅");
                    const isForeign = (item.currencyFrom && item.currencyFrom !== 'TWD') && (item.nameForeign && item.nameForeign !== item.formula);

                    const rowData = [
                        rowIdx + 1,
                        dt,
                        catName,
                        item.formula
                    ];

                    if (hasForeignItems) {
                        if (isForeign) {
                            rowData.push(item.nameForeign || item.formula);
                            rowData.push(item.formula);
                        } else {
                            rowData.push("");
                            rowData.push("");
                        }
                    }

                    rowData.push(
                        numResult,
                        item.currencyFrom || currentFrom
                    );

                    if (showConverted) {
                        rowData.push(
                            convResult,
                            item.currencyTo || currentTo
                        );
                    }

                    if (showTax) {
                        rowData.push(taxMode);
                    }

                    return rowData;
                });

                const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);

                let endColIdx = headers.length - 1;
                if (excelExportConfig.summaryBlock !== false) {
                    let amtColHeader = showConverted ? (I18N[currentLang].excelColConverted || "換算金額") : (I18N[currentLang].excelColResult || "計算結果");
                    let amtColIdx = headers.indexOf(amtColHeader);
                    if (amtColIdx === -1) amtColIdx = 4;
                    const amtColLetter = toColLetter(amtColIdx);

                    const allCatKeys = Array.from(new Set([
                        ...allowedCats,
                        ...itemsToExport.map(item => item.category || 'other')
                    ])).filter(c => c !== 'business');

                    const catStatColIdx = headers.length + 1;
                    const amtStatColIdx = headers.length + 2;
                    endColIdx = amtStatColIdx;

                    const catColKey = toColLetter(catStatColIdx);
                    const statAmtColKey = toColLetter(amtStatColIdx);

                    ws[`${catColKey}1`] = { v: (I18N[currentLang] && I18N[currentLang].excelStatCatHeader) || "分類項目", t: 's' };
                    ws[`${statAmtColKey}1`] = { v: (I18N[currentLang] && I18N[currentLang].excelStatSumHeader) || "加總金額", t: 's' };

                    allCatKeys.forEach((catKey, idx) => {
                        const rowNum = idx + 2;
                        const catLabel = `${getCategoryEmoji(catKey)} ${getCategoryName(catKey)}`;
                        const formula = `SUMIF(C:C, ${catColKey}${rowNum}, ${amtColLetter}:${amtColLetter})`;

                        ws[`${catColKey}${rowNum}`] = { v: catLabel, t: 's' };
                        ws[`${statAmtColKey}${rowNum}`] = { f: formula, t: 'n' };
                    });
                }

                const maxRow = Math.max(rows.length + 1, allowedCats.length + 2, 10);
                const endColKey = toColLetter(endColIdx);
                ws['!ref'] = `A1:${endColKey}${maxRow}`;

                const wb = XLSX.utils.book_new();
                XLSX.utils.book_append_sheet(wb, ws, detailSheetName);

                const colsWidth = [
                    { wch: 6 },
                    { wch: 20 },
                    { wch: 14 },
                    { wch: 26 }
                ];
                if (hasForeignItems) {
                    colsWidth.push({ wch: 26 }, { wch: 26 });
                }
                colsWidth.push({ wch: 14 }, { wch: 10 });
                if (showConverted) {
                    colsWidth.push({ wch: 14 }, { wch: 10 });
                }
                if (showTax) {
                    colsWidth.push({ wch: 12 });
                }
                if (excelExportConfig.summaryBlock !== false) {
                    colsWidth.push({ wch: 4 }, { wch: 16 }, { wch: 16 });
                }
                ws['!cols'] = colsWidth;

                const prefix = (excelExportConfig.filePrefix && excelExportConfig.filePrefix.trim()) || "BusinessCalc";
                const fileName = `${prefix}_${dateSuffix}.xlsx`;

                const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
                const blob = new Blob([wbout], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });

                downloadExcelBlob(blob, fileName);
            };

            // 判斷是否開啟「依日期每天分檔案」
            if (excelExportConfig.splitByDate === true) {
                // 將 flatDetailItems 依本地 YYYY-MM-DD 進行分組
                const groupsByDay = {};
                flatDetailItems.forEach(item => {
                    const d = item.timestamp ? new Date(item.timestamp) : new Date();
                    const year = d.getFullYear();
                    const month = String(d.getMonth() + 1).padStart(2, '0');
                    const day = String(d.getDate()).padStart(2, '0');
                    const dayKey = `${year}-${month}-${day}`;
                    if (!groupsByDay[dayKey]) groupsByDay[dayKey] = [];
                    groupsByDay[dayKey].push(item);
                });

                const dayKeys = Object.keys(groupsByDay).sort();
                for (let i = 0; i < dayKeys.length; i++) {
                    const dayKey = dayKeys[i];
                    await generateAndExportWorkbook(groupsByDay[dayKey], dayKey);
                    // 若有多個檔案，稍微延遲避免瀏覽器阻擋多檔案同時下載
                    if (dayKeys.length > 1 && i < dayKeys.length - 1) {
                        await new Promise(res => setTimeout(res, 350));
                    }
                }
            } else {
                const todayStr = new Date().toISOString().slice(0, 10);
                await generateAndExportWorkbook(flatDetailItems, todayStr);
            }
        } catch(err) {
            console.error("Excel export error:", err);
            showToastMsg((I18N[currentLang].toastExcelFailed || "EXPORT FAILED") + ": " + err.message);
        }
    }

    /* 🔄 同步 Excel 匯出設定選單 UI 狀態 */
    function syncExcelSettingsUI() {
        if (!excelExportConfig) excelExportConfig = { ...DEFAULT_EXCEL_CONFIG };

        // 1. 範圍按鈕
        document.querySelectorAll('.excel-range-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.range === (excelExportConfig.dateRange || 'all'));
        });

        // 2. 分類按鈕
        const allowedCats = Array.isArray(excelExportConfig.categories) ? excelExportConfig.categories : ['food', 'shopping', 'transport', 'other'];
        document.querySelectorAll('.excel-chip').forEach(chip => {
            chip.classList.toggle('active', allowedCats.includes(chip.dataset.cat));
        });

        // 3. 欄位開關
        const optTax = document.getElementById('excel-opt-tax');
        if (optTax) optTax.checked = excelExportConfig.includeTax !== false;

        const optForeign = document.getElementById('excel-opt-foreign');
        if (optForeign) optForeign.checked = excelExportConfig.includeForeign !== false;

        const optConverted = document.getElementById('excel-opt-converted');
        if (optConverted) optConverted.checked = excelExportConfig.includeConverted !== false;

        // 4. 統計與展平開關
        const optSummary = document.getElementById('excel-opt-summary-block');
        if (optSummary) optSummary.checked = excelExportConfig.summaryBlock !== false;

        const optFlatten = document.getElementById('excel-opt-flatten');
        if (optFlatten) optFlatten.checked = excelExportConfig.flattenSubItems !== false;

        const optSplitByDate = document.getElementById('excel-opt-split-by-date');
        if (optSplitByDate) optSplitByDate.checked = excelExportConfig.splitByDate === true;

        // 5. 文字輸入框
        const prefixInput = document.getElementById('excel-file-prefix');
        if (prefixInput) prefixInput.value = excelExportConfig.filePrefix || 'BusinessCalc';

        const sheetInput = document.getElementById('excel-sheet-name');
        if (sheetInput) sheetInput.value = excelExportConfig.sheetName || (I18N[currentLang].excelDetailSheet || '記帳明細');

        // 6. 儲存位置按鈕與指定資料夾區塊
        const loc = excelExportConfig.saveLocation || 'downloads';
        document.querySelectorAll('.excel-location-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.location === loc);
        });

        const customFolderRow = document.getElementById('excel-custom-folder-row');
        const customFolderName = document.getElementById('excel-custom-folder-name');
        if (customFolderRow) {
            if (loc === 'custom') {
                customFolderRow.style.display = 'flex';
                if (customFolderName) {
                    if (excelExportConfig.customDirName) {
                        customFolderName.textContent = excelExportConfig.customDirName;
                    } else {
                        customFolderName.textContent = I18N[currentLang].excelNoFolderSelected || '未指定資料夾 (點擊指定)';
                    }
                }
            } else {
                customFolderRow.style.display = 'none';
            }
        }
    }

    /* 📁 IndexedDB 專屬 DirectoryHandle 持久化鍵 */
    const IDB_KEY_EXCEL_DIR_HANDLE = 'excel_custom_dir_handle';

    /* 檢查並請求 DirectoryHandle 的讀寫權限 */
    async function verifyDirectoryPermission(dirHandle) {
        if (!dirHandle || typeof dirHandle.queryPermission !== 'function') return false;
        const opts = { mode: 'readwrite' };
        if ((await dirHandle.queryPermission(opts)) === 'granted') return true;
        if ((await dirHandle.requestPermission(opts)) === 'granted') return true;
        return false;
    }

    /* 喚起系統資料夾選擇器並儲存至 IndexedDB */
    async function pickExcelCustomFolder() {
        if (typeof window.showDirectoryPicker !== 'function') {
            showToastMsg(I18N[currentLang].excelFolderNotSupported || "當前瀏覽器不支援直接指定資料夾，已自動改用預設下載。");
            excelExportConfig.saveLocation = 'downloads';
            localStorage.setItem(KEY_EXCEL_SETTINGS, JSON.stringify(excelExportConfig));
            syncExcelSettingsUI();
            updateGliders();
            return false;
        }

        try {
            const dirHandle = await window.showDirectoryPicker({
                mode: 'readwrite'
            });
            if (dirHandle) {
                await saveToIDB(IDB_KEY_EXCEL_DIR_HANDLE, dirHandle);
                excelExportConfig.customDirName = dirHandle.name;
                excelExportConfig.saveLocation = 'custom';
                localStorage.setItem(KEY_EXCEL_SETTINGS, JSON.stringify(excelExportConfig));
                syncExcelSettingsUI();
                showToastMsg(`${I18N[currentLang].excelFolderSaved || "已設定儲存資料夾："} ${dirHandle.name}`);
                return true;
            }
        } catch (err) {
            if (err.name === 'AbortError') return false;
            console.warn('pickExcelCustomFolder error:', err);
            showToastMsg(I18N[currentLang].excelFolderPermissionDenied || "未取得資料夾存取權限");
        }
        return false;
    }

    /* 💾 通用二進位 Blob 下載輔助函數 (支援已指定資料夾、直接寫入與傳統下載) */
    async function downloadExcelBlob(blob, fileName) {
        // 若使用者設定為「指定資料夾」
        if (excelExportConfig.saveLocation === 'custom') {
            try {
                let dirHandle = await loadFromIDB(IDB_KEY_EXCEL_DIR_HANDLE);
                // 若尚未選取過資料夾，先喚起選擇器
                if (!dirHandle) {
                    const picked = await pickExcelCustomFolder();
                    if (picked) dirHandle = await loadFromIDB(IDB_KEY_EXCEL_DIR_HANDLE);
                }

                if (dirHandle) {
                    const hasPerm = await verifyDirectoryPermission(dirHandle);
                    if (hasPerm) {
                        const fileHandle = await dirHandle.getFileHandle(fileName, { create: true });
                        const writable = await fileHandle.createWritable();
                        await writable.write(blob);
                        await writable.close();
                        showToastMsg(`${I18N[currentLang].toastExcelExported || "EXCEL EXPORTED"} (${dirHandle.name})`);
                        return;
                    } else {
                        showToastMsg(I18N[currentLang].excelFolderPermissionDenied || "未取得資料夾存取權限，改用預設下載");
                    }
                }
            } catch (err) {
                console.warn('Custom directory write error, fallback to normal download:', err);
            }
        }

        // 常規瀏覽器預設下載
        if (window.navigator && window.navigator.msSaveOrOpenBlob) {
            window.navigator.msSaveOrOpenBlob(blob, fileName);
        } else {
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = fileName;
            document.body.appendChild(a);
            a.click();
            setTimeout(() => {
                if (a.parentNode) a.parentNode.removeChild(a);
                URL.revokeObjectURL(url);
            }, 1000);
        }
        showToastMsg(I18N[currentLang].toastExcelExported || "EXCEL EXPORTED");
    }



    /* 💬 格式化純文字分享至 LINE / 原生系統分享 */
    function shareHistoryText() {
        triggerVibration(false);
        if (!calcHistory || calcHistory.length === 0) {
            showToastMsg(I18N[currentLang].noHistory || "NO HISTORY");
            return;
        }
        const lines = [
            `📊 【Business Calculator】記帳與計算清單`,
            `📅 匯出時間：${new Date().toLocaleString()}`,
            `────────────────────`
        ];
        const summaryCurr = (currentHistoryMode === 'accounting') ? (currentTo || currentFrom || 'TWD') : (currentFrom || 'TWD');
        let total = 0;
        const shareItems = calcHistory.filter(item => {
            const cat = item.category || 'business';
            return currentHistoryMode === 'accounting' ? cat !== 'business' : cat === 'business';
        });
        const itemsToShare = shareItems.length > 0 ? shareItems : calcHistory;
        itemsToShare.forEach((item, idx) => {
            const catEmoji = getCategoryEmoji(item.category || 'other');
            const catName = getCategoryName(item.category || 'other');
            const resVal = typeof item.result === 'number' ? item.result : parseFloat(String(item.result).replace(/,/g, '')) || 0;
            const currFrom = item.currencyFrom || currentFrom;
            total += convertHistoryAmount(resVal, currFrom, summaryCurr);
            lines.push(`${idx + 1}. [${catEmoji} ${catName}] ${item.formula} = ${formatNumber(item.result)} ${currFrom}`);
        });
        lines.push(`────────────────────`);
        lines.push(`💰 累計總額：${formatNumber(Number(total.toFixed(decimals)))} ${summaryCurr}`);
        const shareText = lines.join('\n');

        copyTextToClipboard(shareText);
    }

    function copyTextToClipboard(text) {
        const execFallback = () => {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.style.position = 'fixed';
            ta.style.top = '0';
            ta.style.left = '0';
            ta.style.width = '2em';
            ta.style.height = '2em';
            ta.style.padding = '0';
            ta.style.border = 'none';
            ta.style.outline = 'none';
            ta.style.boxShadow = 'none';
            ta.style.background = 'transparent';
            ta.setAttribute('readonly', '');
            document.body.appendChild(ta);
            ta.focus();
            ta.select();
            ta.setSelectionRange(0, 999999);
            document.execCommand('copy');
            document.body.removeChild(ta);
            showToastMsg(I18N[currentLang].toastHistoryShared || "ALL RECORDS COPIED!");
        };

        if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext) {
            navigator.clipboard.writeText(text).then(() => {
                showToastMsg(I18N[currentLang].toastHistoryShared || "ALL RECORDS COPIED!");
            }).catch(() => {
                execFallback();
            });
        } else {
            execFallback();
        }
    }

    function showToastMsg(msg) {
        const toast = document.getElementById('global-toast');
        const headerArea = document.getElementById('header-area');
        if (toastTimer) {
            clearTimeout(toastTimer);
            toastTimer = null;
        }
        
        // 重置行內樣式，確保進場與離場動畫乾淨觸發
        toast.style.transition = '';
        toast.style.transform = '';
        toast.style.opacity = '';
        toast.style.filter = '';

        toast.textContent = msg;
        toast.classList.add('show');
        if (headerArea) headerArea.classList.add('toast-active');
        
        toastTimer = setTimeout(() => {
            toast.classList.remove('show');
            if (headerArea) headerArea.classList.remove('toast-active');
        }, 2200); 
    }

    /* ─── iOS 風格正交三方位（正上 / 正左 / 正右，無斜向）快速關閉通知手勢 ─── */
    function setupToastSwipeDismiss() {
        const toast = document.getElementById('global-toast');
        const headerArea = document.getElementById('header-area');
        if (!toast) return;

        let startX = 0;
        let startY = 0;
        let currentX = 0;
        let currentY = 0;
        let isDragging = false;
        let dragAxis = null; // 'horizontal' | 'vertical' | null
        let startTime = 0;
        let activePointerId = null;

        const onPointerDown = (e) => {
            if (!toast.classList.contains('show')) return;
            isDragging = true;
            dragAxis = null;
            activePointerId = e.pointerId;
            startX = e.clientX;
            startY = e.clientY;
            currentX = e.clientX;
            currentY = e.clientY;
            startTime = performance.now();
            toast.style.transition = 'none';
            try {
                toast.setPointerCapture(e.pointerId);
            } catch (err) {}
        };

        const onPointerMove = (e) => {
            if (!isDragging || e.pointerId !== activePointerId) return;
            currentX = e.clientX;
            currentY = e.clientY;
            const deltaX = currentX - startX;
            const deltaY = currentY - startY;

            // 鎖定單一軸向（正交方位，禁止斜向拖曳）
            if (!dragAxis) {
                const totalDist = Math.hypot(deltaX, deltaY);
                if (totalDist >= 4) {
                    dragAxis = Math.abs(deltaX) > Math.abs(deltaY) ? 'horizontal' : 'vertical';
                }
            }

            if (dragAxis === 'horizontal') {
                // 正左 / 正右（Y 軸嚴格鎖定在 -50%，無任何垂直偏移）
                const dist = Math.abs(deltaX);
                const progress = Math.min(1, dist / 70);
                const scale = 1 - progress * 0.12;
                const opacity = 1 - progress * 0.55;

                toast.style.transform = `translate(calc(-50% + ${deltaX}px), -50%) scale(${scale})`;
                toast.style.opacity = opacity;
            } else if (dragAxis === 'vertical') {
                // 正上 / 正下（X 軸嚴格鎖定在 -50%，無任何水平偏移）
                const effectiveY = deltaY < 0 ? deltaY : deltaY * 0.22;
                const dist = Math.abs(deltaY);
                const progress = Math.min(1, dist / 50);
                const scale = 1 - progress * 0.15;
                const opacity = deltaY < 0 ? (1 - progress * 0.6) : 1;

                toast.style.transform = `translate(-50%, calc(-50% + ${effectiveY}px)) scale(${scale})`;
                toast.style.opacity = opacity;
            }
        };

        const onPointerUp = (e) => {
            if (!isDragging || e.pointerId !== activePointerId) return;
            isDragging = false;
            try {
                toast.releasePointerCapture(e.pointerId);
            } catch (err) {}

            const deltaX = currentX - startX;
            const deltaY = currentY - startY;
            const elapsed = Math.max(1, performance.now() - startTime);
            const velocityX = deltaX / elapsed; // px/ms
            const velocityY = deltaY / elapsed; // px/ms

            // 判定主要方向（若未鎖定軸向但有快速撥動）
            const resolvedAxis = dragAxis || (Math.abs(deltaX) > Math.abs(deltaY) ? 'horizontal' : 'vertical');

            if (resolvedAxis === 'vertical') {
                const isUpDismiss = deltaY < -12 || velocityY < -0.25;
                if (isUpDismiss) {
                    // 正向上滑動：觸發標準對稱倒放離場收回動畫
                    if (toastTimer) {
                        clearTimeout(toastTimer);
                        toastTimer = null;
                    }
                    toast.style.transition = '';
                    toast.style.transform = '';
                    toast.style.opacity = '';
                    toast.style.filter = '';

                    toast.classList.remove('show');
                    if (headerArea) headerArea.classList.remove('toast-active');
                    triggerVibration(false);
                } else {
                    // 未達門檻：彈回原位
                    toast.style.transition = 'transform 0.35s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.25s ease';
                    toast.style.transform = '';
                    toast.style.opacity = '';
                    toast.style.filter = '';
                }
            } else if (resolvedAxis === 'horizontal') {
                const isLeftDismiss = deltaX < -16 || velocityX < -0.25;
                const isRightDismiss = deltaX > 16 || velocityX > 0.25;

                if (isLeftDismiss || isRightDismiss) {
                    // 正左 / 正右滑動：純水平平移飛出
                    if (toastTimer) {
                        clearTimeout(toastTimer);
                        toastTimer = null;
                    }
                    const dir = isLeftDismiss ? -1 : 1;
                    toast.style.transition = 'transform 0.26s cubic-bezier(0.32, 0, 0.67, 0), opacity 0.22s ease-out, filter 0.22s ease-out';
                    toast.style.transform = `translate(calc(-50% + ${dir * 140}px), -50%) scale(0.8)`;
                    toast.style.opacity = '0';
                    toast.style.filter = 'blur(4px)';
                    if (headerArea) headerArea.classList.remove('toast-active');

                    toastTimer = setTimeout(() => {
                        toast.classList.remove('show');
                        toast.style.transition = '';
                        toast.style.transform = '';
                        toast.style.opacity = '';
                        toast.style.filter = '';
                        toastTimer = null;
                    }, 260);
                    triggerVibration(false);
                } else {
                    // 未達門檻：彈回原位
                    toast.style.transition = 'transform 0.35s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.25s ease';
                    toast.style.transform = '';
                    toast.style.opacity = '';
                    toast.style.filter = '';
                }
            } else {
                // 點擊未移動：彈回原位
                toast.style.transition = 'transform 0.35s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.25s ease';
                toast.style.transform = '';
                toast.style.opacity = '';
                toast.style.filter = '';
            }

            dragAxis = null;
            activePointerId = null;
        };

        const onPointerCancel = (e) => {
            if (!isDragging || e.pointerId !== activePointerId) return;
            isDragging = false;
            try {
                toast.releasePointerCapture(e.pointerId);
            } catch (err) {}
            toast.style.transition = '';
            toast.style.transform = '';
            toast.style.opacity = '';
            toast.style.filter = '';
            dragAxis = null;
            activePointerId = null;
        };

        toast.addEventListener('pointerdown', onPointerDown);
        toast.addEventListener('pointermove', onPointerMove);
        toast.addEventListener('pointerup', onPointerUp);
        toast.addEventListener('pointercancel', onPointerCancel);
    }

    function setupDragToScroll(wrapperId) {
        const wrapper = document.getElementById(wrapperId);
        if (!wrapper) return;

        let isDown = false;
        let startX = 0;
        let startScrollLeft = 0;
        let currentOverscroll = 0;
        let bounceAnimFrame = null;

        function getScaler(el) {
            return el.querySelector('.text-scaler') || el.firstElementChild;
        }

        function setScalerTransform(scaler, overscroll = 0) {
            if (!scaler) return;
            const ratio = parseFloat(scaler.dataset.currentRatio) || 1;
            const scaleStr = (ratio < 1) ? `scale(${ratio})` : 'scale(1)';
            scaler.style.transform = (overscroll !== 0) 
                ? `${scaleStr} translate3d(${-overscroll}px, 0, 0)` 
                : `${scaleStr} translate3d(0, 0, 0)`;
        }

        function getVisualScrollBounds(el) {
            const scaler = getScaler(el);
            const containerWidth = el.clientWidth;
            if (!scaler || containerWidth <= 0) {
                return { minScroll: 0, maxScroll: 0 };
            }
            const contentWidth = scaler.scrollWidth;
            if (contentWidth <= containerWidth) {
                return { minScroll: 0, maxScroll: 0 };
            }

            const ratio = Math.max(containerWidth / contentWidth, MIN_SCALE_RATIO);
            const visualContentWidth = contentWidth * ratio;
            if (visualContentWidth <= containerWidth) {
                return { minScroll: 0, maxScroll: 0 };
            } else {
                const maxScroll = Math.max(0, visualContentWidth - containerWidth);
                return { minScroll: 0, maxScroll };
            }
        }

        function animateBounceBack(duration = 320) {
            if (bounceAnimFrame) {
                cancelAnimationFrame(bounceAnimFrame);
                bounceAnimFrame = null;
            }

            const scaler = getScaler(wrapper);
            const { minScroll, maxScroll } = getVisualScrollBounds(wrapper);

            const startScroll = wrapper.scrollLeft;
            const targetScroll = Math.max(minScroll, Math.min(wrapper.scrollLeft, maxScroll));

            const startOverscroll = currentOverscroll;
            const targetOverscroll = 0;

            if (Math.abs(startOverscroll) < 0.1 && Math.abs(startScroll - targetScroll) < 0.5) {
                currentOverscroll = 0;
                setScalerTransform(scaler, 0);
                wrapper.scrollLeft = targetScroll;
                return;
            }

            const startTime = performance.now();

            function easeOutSpring(t) {
                return 1 - Math.pow(1 - t, 4);
            }

            function step(currentTime) {
                const elapsed = currentTime - startTime;
                const progress = Math.min(elapsed / duration, 1);
                const ease = easeOutSpring(progress);

                const nowOverscroll = startOverscroll + (targetOverscroll - startOverscroll) * ease;
                currentOverscroll = nowOverscroll;

                setScalerTransform(scaler, nowOverscroll);

                wrapper.scrollLeft = startScroll + (targetScroll - startScroll) * ease;

                if (progress < 1) {
                    bounceAnimFrame = requestAnimationFrame(step);
                } else {
                    currentOverscroll = 0;
                    setScalerTransform(scaler, 0);
                    wrapper.scrollLeft = targetScroll;
                    bounceAnimFrame = null;
                }
            }
            bounceAnimFrame = requestAnimationFrame(step);
        }

        let scrollTimeout;
        wrapper.addEventListener('scroll', () => {
            if (isDown) return;
            clearTimeout(scrollTimeout);
            scrollTimeout = setTimeout(() => {
                if (!isDown && (currentOverscroll !== 0 || wrapper.scrollLeft < 0 || wrapper.scrollLeft > getVisualScrollBounds(wrapper).maxScroll)) {
                    animateBounceBack(320);
                }
            }, 80);
        });

        wrapper.addEventListener('pointerdown', (e) => {
            if (bounceAnimFrame) {
                cancelAnimationFrame(bounceAnimFrame);
                bounceAnimFrame = null;
            }

            isDown = true;
            startX = e.clientX;
            startScrollLeft = wrapper.scrollLeft;
            currentOverscroll = 0;
            try { wrapper.setPointerCapture(e.pointerId); } catch(err) {}
        });

        wrapper.addEventListener('pointermove', (e) => {
            if (!isDown) return;

            const scaler = getScaler(wrapper);
            const { minScroll, maxScroll } = getVisualScrollBounds(wrapper);
            const deltaX = startX - e.clientX;
            const targetScroll = startScrollLeft + deltaX;

            if (targetScroll < minScroll) {
                wrapper.scrollLeft = minScroll;
                const rawOverscroll = targetScroll - minScroll;
                currentOverscroll = rawOverscroll * 0.35;
                setScalerTransform(scaler, currentOverscroll);
            } else if (targetScroll > maxScroll) {
                wrapper.scrollLeft = maxScroll;
                const rawOverscroll = targetScroll - maxScroll;
                currentOverscroll = rawOverscroll * 0.35;
                setScalerTransform(scaler, currentOverscroll);
            } else {
                currentOverscroll = 0;
                setScalerTransform(scaler, 0);
                wrapper.scrollLeft = targetScroll;
            }
        });

        const stopDrag = (e) => {
            if (isDown) {
                isDown = false;
                try { wrapper.releasePointerCapture(e.pointerId); } catch(err) {}
                animateBounceBack(320);
            }
        };

        wrapper.addEventListener('pointerup', stopDrag);
        wrapper.addEventListener('pointerleave', stopDrag);
        wrapper.addEventListener('pointercancel', stopDrag);
    }

    function setupCopyFeature(wrapperId, getTextFn, successMsgKey) {
        const el = document.getElementById(wrapperId);
        if (!el) return;
        let longPressTimer = null;
        let startX = 0;
        let startY = 0;

        const executeCopy = () => {
            const valToCopy = getTextFn();
            if (!valToCopy || valToCopy.trim() === "") return;
            
            const fallbackCopy = (text) => {
                const textArea = document.createElement("textarea");
                textArea.value = text;
                textArea.style.position = "fixed"; 
                textArea.style.left = "-999999px";
                document.body.appendChild(textArea);
                textArea.select();
                try {
                    document.execCommand('copy');
                    triggerVibration(); 
                    showToastMsg(I18N[currentLang][successMsgKey]);
                } catch (err) {
                    console.error('Fallback copy failed', err);
                }
                document.body.removeChild(textArea);
            };

            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(valToCopy).then(() => {
                    triggerVibration(); showToastMsg(I18N[currentLang][successMsgKey]);
                }).catch(() => fallbackCopy(valToCopy));
            } else {
                fallbackCopy(valToCopy);
            }
        };

        const cancelPress = () => {
            if (longPressTimer) {
                clearTimeout(longPressTimer);
                longPressTimer = null;
            }
        };

        const startPress = (e) => {
            startX = e.clientX || 0;
            startY = e.clientY || 0;
            longPressTimer = setTimeout(executeCopy, 450);
        };

        const checkMove = (e) => {
            if (!longPressTimer) return;
            const moveX = Math.abs((e.clientX || 0) - startX);
            const moveY = Math.abs((e.clientY || 0) - startY);
            if (moveX > 8 || moveY > 8) {
                cancelPress();
            }
        };

        el.addEventListener('pointerdown', startPress);
        el.addEventListener('pointermove', checkMove);
        el.addEventListener('pointerup', cancelPress);
        el.addEventListener('pointerleave', cancelPress);
        el.addEventListener('pointercancel', cancelPress);
    }

    function changeDecimals(delta) {
        triggerVibration();
        decimals = Math.max(0, Math.min(6, decimals + delta));
        document.getElementById('decimal-display').textContent = decimals;
        localStorage.setItem(KEY_DECIMALS, decimals.toString());
        calculateExchange();
    }

    function updateGliders() {
        document.querySelectorAll('.option-selector').forEach(selector => {
            let glider = selector.querySelector('.selector-glider');
            if (!glider) {
                glider = document.createElement('div');
                glider.className = 'selector-glider';
                selector.prepend(glider);
            }
            const activeBtn = selector.querySelector('.selector-btn.active, .lang-btn.active, .font-btn.active, .grid-preset-btn.active, .pool-tab-btn.active, .mode-btn.active, .theme-mode-btn.active, .excel-range-btn.active, .excel-location-btn.active');
            if (activeBtn && activeBtn.offsetWidth > 0) {
                glider.style.width = `${activeBtn.offsetWidth}px`;
                glider.style.transform = `translate3d(${activeBtn.offsetLeft}px, 0, 0)`;
                glider.style.opacity = '1';
            } else {
                glider.style.opacity = '0';
            }
        });
    }

    function applyTranslations() {
        document.querySelectorAll('[data-i18n]').forEach(el => {
            const key = el.dataset.i18n;
            if (I18N[currentLang] && I18N[currentLang][key]) {
                el.textContent = I18N[currentLang][key];
            }
        });

        document.querySelectorAll('[data-i18n-title]').forEach(el => {
            const key = el.dataset.i18nTitle;
            if (I18N[currentLang] && I18N[currentLang][key]) {
                el.title = I18N[currentLang][key];
            }
        });

        document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
            const key = el.dataset.i18nPlaceholder;
            if (I18N[currentLang] && I18N[currentLang][key]) {
                el.placeholder = I18N[currentLang][key];
            }
        });

        document.querySelectorAll('[data-currency-name]').forEach(el => {
            const code = el.dataset.currencyName;
            if (I18N[currentLang].currencies[code]) {
                el.textContent = I18N[currentLang].currencies[code];
            }
        });

        document.querySelectorAll('.graph-fn-dot').forEach(dot => {
            if (I18N[currentLang] && I18N[currentLang].graphCustomColorTitle) {
                dot.title = I18N[currentLang].graphCustomColorTitle;
            }
        });
    }
    window.applyTranslations = applyTranslations;

    /* 語言切換機制 */
    function setLanguage(lang) {
        triggerVibration();
        currentLang = lang;
        localStorage.setItem(KEY_LANG, currentLang);

        document.querySelectorAll('.lang-btn').forEach(btn => {
            if (btn.dataset.lang === currentLang) btn.classList.add('active');
            else btn.classList.remove('active');
        });

        applyTranslations();

        if (typeof window.updateGeminiKeyUI === 'function') {
            window.updateGeminiKeyUI();
        }
        const gSettingsBtn = document.getElementById('btn-graph-settings');
        if (gSettingsBtn && I18N[currentLang] && I18N[currentLang].graphSettingsTitle) {
            gSettingsBtn.title = I18N[currentLang].graphSettingsTitle;
        }

        requestAnimationFrame(() => updateGliders());
        setTimeout(updateGliders, 50);

        selectCurrency('from', currentFrom, flags[currentFrom]);
        selectCurrency('to', currentTo, flags[currentTo]);
        updateTaxBadgeUI();
        syncRateInputsUI();

        updateRateFreshnessUI();

        renderHistory();
        updateDisplay();
        renderKeyPool(activePoolCategory);
        if (window.ModeManager && typeof window.ModeManager.refreshLabels === 'function') {
            window.ModeManager.refreshLabels();
        }

        const displayContainer = document.getElementById('display-container');
        if (displayContainer) {
            displayContainer.classList.remove('slide-refresh');
            requestAnimationFrame(() => {
                displayContainer.classList.add('slide-refresh');
            });
        }

        if (typeof window.fetchGpsLocation === 'function') {
            const scanMenu = document.getElementById('ai-scan-menu');
            if (scanMenu && scanMenu.classList.contains('show')) {
                window.fetchGpsLocation();
            }
        }
    }

    /* 字體切換機制 */
    function setFontStyle(type) {
        triggerVibration();
        fontStyle = type;
        localStorage.setItem(KEY_FONT_STYLE, fontStyle);

        document.body.classList.remove('font-tech', 'font-business', 'font-cute');
        document.body.classList.add(`font-${fontStyle}`);

        document.querySelectorAll('.font-btn').forEach(btn => {
            if (btn.dataset.font === fontStyle) btn.classList.add('active');
            else btn.classList.remove('active');
        });
        updateGliders();

        autoScaleText('result-scaler', 'result-wrapper');
        autoScaleText('formula-scaler', 'formula-wrapper');
        autoScaleText('converted-scaler', 'converted-wrapper');

        const displayContainer = document.getElementById('display-container');
        if (displayContainer) {
            displayContainer.classList.remove('slide-refresh');
            requestAnimationFrame(() => {
                displayContainer.classList.add('slide-refresh');
            });
        }
    }

    /* 大數字顯示方式切換機制 (直接顯示超大數字 / 科學記號) */
    function setLargeNumberFormat(mode) {
        triggerVibration();
        largeNumberFormat = mode;
        localStorage.setItem(KEY_LARGE_NUMBER_FORMAT, largeNumberFormat);

        document.querySelectorAll('.number-format-btn').forEach(btn => {
            if (btn.dataset.format === largeNumberFormat) btn.classList.add('active');
            else btn.classList.remove('active');
        });

        requestAnimationFrame(() => updateGliders());
        setTimeout(updateGliders, 50);

        updateDisplay();
        renderHistory();

        const displayContainer = document.getElementById('display-container');
        if (displayContainer) {
            displayContainer.classList.remove('slide-refresh');
            requestAnimationFrame(() => {
                displayContainer.classList.add('slide-refresh');
            });
        }
    }

    function updateTaxRate(code, val) {
        customTaxRates[code] = parseFloat(val) || 0;
        localStorage.setItem(KEY_TAX_RATES, JSON.stringify(customTaxRates));
        calculateExchange();
    }

    function syncRateInputsUI() {
        const baseCurrText = I18N[currentLang].currShort[baseRateCurrency] || baseRateCurrency;
        document.getElementById('rate-base-title').textContent = `${I18N[currentLang].basePrefix}${baseCurrText}`;
        const baseRateInUSD = rates[baseRateCurrency] || 1;

        ['TWD', 'JPY', 'USD', 'KRW', 'EUR', 'CNY', 'MYR', 'SGD', 'AUD', 'VND', 'THB'].forEach(code => {
            const input = document.getElementById(`rate-input-${code}`);
            if (input) {
                if (code === baseRateCurrency) {
                    input.value = "1";
                    input.disabled = true;
                    input.style.opacity = "0.5";
                } else {
                    input.disabled = false;
                    input.style.opacity = "1";
                    const relativeRate = (rates[code] || 1) / baseRateInUSD;
                    input.value = parseFloat(relativeRate.toFixed(3));
                }
            }
        });
    }

    function setBaseCurrency(code) {
        triggerVibration();
        baseRateCurrency = code;
        syncRateInputsUI();
    }

    function updateCustomRate(code, val) {
        const relativeVal = parseFloat(val);
        if (!isNaN(relativeVal) && relativeVal > 0) {
            const baseRateInUSD = rates[baseRateCurrency] || 1;
            rates[code] = parseFloat((relativeVal * baseRateInUSD).toFixed(3));
            
            const nowStr = "Custom";
            localStorage.setItem(KEY_RATES, JSON.stringify(rates));
            localStorage.setItem(KEY_RATES_TIME, nowStr);
            document.getElementById('last-updated').textContent = `${I18N[currentLang].updatedPrefix}${I18N[currentLang].customTag}`;
            calculateExchange();
        }
    }

    function applyThemeColor(colorStr) {
        document.documentElement.style.setProperty('--accent-main', colorStr);
        localStorage.setItem(KEY_THEME_COLOR, colorStr);
    }

    function renderThemePalette() {
        const palette = document.getElementById('theme-palette');
        if (!palette) return;
        const savedColor = localStorage.getItem(KEY_THEME_COLOR) || '#29b6f6';
        const customMenu = document.getElementById('custom-color-menu');
        const isMenuOpen = customMenu && customMenu.classList.contains('show');
        const isCustom = isMenuOpen || !THEME_COLORS.includes(savedColor);

        let html = THEME_COLORS.map(c => `
            <div class="color-swatch ${!isCustom && c === savedColor ? 'active' : ''}" style="background:${c}" data-color="${c}"></div>
        `).join('');
        const customBg = isCustom ? `style="background:${savedColor}"` : '';
        html += `<div class="color-swatch custom-btn ${isCustom ? 'active' : ''}" ${customBg}>+</div>`;
        palette.innerHTML = html;
        applyThemeColor(savedColor);
    }

    // RGB to HSV Conversion
    function rgbToHsv(r, g, b) {
        r /= 255; g /= 255; b /= 255;
        const max = Math.max(r, g, b), min = Math.min(r, g, b);
        let h, s, v = max;
        const d = max - min;
        s = max === 0 ? 0 : d / max;
        if (max === min) {
            h = 0;
        } else {
            switch (max) {
                case r: h = (g - b) / d + (g < b ? 6 : 0); break;
                case g: h = (b - r) / d + 2; break;
                case b: h = (r - g) / d + 4; break;
            }
            h /= 6;
        }
        return { h: h * 360, s, v };
    }

    // HSV to RGB Conversion
    function hsvToRgb(h, s, v) {
        let r, g, b;
        const i = Math.floor(h / 60);
        const f = h / 60 - i;
        const p = v * (1 - s);
        const q = v * (1 - f * s);
        const t = v * (1 - (1 - f) * s);
        switch (i % 6) {
            case 0: r = v; g = t; b = p; break;
            case 1: r = q; g = v; b = p; break;
            case 2: r = p; g = v; b = t; break;
            case 3: r = p; g = q; b = v; break;
            case 4: r = t; g = p; b = v; break;
            case 5: r = v; g = p; b = q; break;
        }
        return {
            r: Math.round(r * 255),
            g: Math.round(g * 255),
            b: Math.round(b * 255)
        };
    }

    // Custom Color Picker State
    let curH = 180;
    let curS = 1;
    let curV = 1;

    function updateCustomPickerVisuals(hex, r, g, b) {
        const colorField = document.getElementById('color-field');
        if (colorField) {
            colorField.style.backgroundColor = `hsl(${curH}, 100%, 50%)`;
        }
        
        const handle = document.getElementById('color-field-handle');
        if (handle) {
            handle.style.left = `${curS * 100}%`;
            handle.style.top = `${(1 - curV) * 100}%`;
        }
        
        const hueHandle = document.getElementById('hue-slider-handle');
        if (hueHandle) {
            hueHandle.style.top = `${(curH / 360) * 100}%`;
        }
        
        const inputHex = document.getElementById('hex-input');
        if (inputHex) inputHex.value = hex.replace('#', '').toUpperCase();
        
        const valR = document.getElementById('val-r');
        const valG = document.getElementById('val-g');
        const valB = document.getElementById('val-b');
        if (valR) valR.textContent = r;
        if (valG) valG.textContent = g;
        if (valB) valB.textContent = b;
    }

    function syncCustomBtnVisuals(hex) {
        const palette = document.getElementById('theme-palette');
        if (palette) {
            const customBtn = palette.querySelector('.custom-btn');
            if (customBtn) {
                customBtn.style.backgroundColor = hex;
                if (!customBtn.classList.contains('active')) {
                    palette.querySelectorAll('.color-swatch').forEach(s => s.classList.remove('active'));
                    customBtn.classList.add('active');
                }
            }
        }
    }

    let customPickerCallback = null;
    let customPickerOrigParent = null;
    let customPickerOrigNext = null;

    function updateCustomPicker() {
        const rgb = hsvToRgb(curH, curS, curV);
        const hex = "#" + ((1 << 24) + (rgb.r << 16) + (rgb.g << 8) + rgb.b).toString(16).slice(1).toUpperCase();
        
        updateCustomPickerVisuals(hex, rgb.r, rgb.g, rgb.b);
        if (typeof customPickerCallback === 'function') {
            customPickerCallback(hex);
        } else {
            applyThemeColor(hex);
            syncCustomBtnVisuals(hex);
        }
    }

    function syncPickerFromHex(hex) {
        if (!hex.startsWith('#')) hex = '#' + hex;
        if (/^#[0-9A-F]{6}$/i.test(hex)) {
            const r = parseInt(hex.slice(1, 3), 16);
            const g = parseInt(hex.slice(3, 5), 16);
            const b = parseInt(hex.slice(5, 7), 16);
            const hsv = rgbToHsv(r, g, b);
            curH = hsv.h;
            curS = hsv.s;
            curV = hsv.v;
            updateCustomPickerVisuals(hex, r, g, b);
        }
    }

    const toggleCustomColorMenu = throttle(function() {
        triggerVibration();
        const menu = document.getElementById('custom-color-menu');
        if (menu) {
            const isShowing = menu.classList.toggle('show');
            if (isShowing) {
                const activeColor = localStorage.getItem(KEY_THEME_COLOR) || '#29b6f6';
                syncPickerFromHex(activeColor);
            }
        }
        renderThemePalette();
    }, 250);

    function updateFromHex() {
        let hex = document.getElementById('hex-input').value;
        if (!hex.startsWith('#')) hex = '#' + hex;
        if (/^#[0-9A-F]{6}$/i.test(hex)) {
            const r = parseInt(hex.slice(1, 3), 16);
            const g = parseInt(hex.slice(3, 5), 16);
            const b = parseInt(hex.slice(5, 7), 16);
            const hsv = rgbToHsv(r, g, b);
            curH = hsv.h;
            curS = hsv.s;
            curV = hsv.v;
            updateCustomPickerVisuals(hex, r, g, b);
            if (typeof customPickerCallback === 'function') {
                customPickerCallback(hex);
            } else {
                applyThemeColor(hex);
                syncCustomBtnVisuals(hex);
            }
        }
    }

    function closeExternalColorPicker() {
        const pop = document.getElementById('graph-color-popover');
        const menu = document.getElementById('custom-color-menu');
        if (pop) pop.classList.remove('show');
        if (menu && customPickerOrigParent) {
            menu.classList.remove('show');
            if (customPickerOrigNext && customPickerOrigNext.parentNode === customPickerOrigParent) {
                customPickerOrigParent.insertBefore(menu, customPickerOrigNext);
            } else {
                customPickerOrigParent.appendChild(menu);
            }
        }
        customPickerCallback = null;
    }

    window.bCalcColorPicker = {
        open(initialHex, anchorEl, onChange) {
            const menu = document.getElementById('custom-color-menu');
            if (!menu) return;
            if (!customPickerOrigParent) {
                customPickerOrigParent = menu.parentNode;
                customPickerOrigNext = menu.nextSibling;
            }
            let pop = document.getElementById('graph-color-popover');
            if (!pop) {
                pop = document.createElement('div');
                pop.id = 'graph-color-popover';
                pop.className = 'graph-color-popover';
                document.body.appendChild(pop);
                window.addEventListener('pointerdown', (e) => {
                    if (!pop.classList.contains('show')) return;
                    if (!pop.contains(e.target) && !e.target.closest('.graph-fn-dot')) {
                        closeExternalColorPicker();
                    }
                });
            }
            customPickerCallback = typeof onChange === 'function' ? onChange : null;
            pop.appendChild(menu);
            menu.classList.add('show');
            pop.classList.add('show');

            if (anchorEl && anchorEl.getBoundingClientRect) {
                const r = anchorEl.getBoundingClientRect();
                const popW = Math.min(320, window.innerWidth - 24);
                const left = Math.max(12, Math.min(window.innerWidth - popW - 12, r.left));
                const top = Math.min(window.innerHeight - 280, r.bottom + 8);
                pop.style.left = `${Math.round(left)}px`;
                pop.style.top = `${Math.max(12, Math.round(top))}px`;
            }
            syncPickerFromHex(initialHex || '#5E9FD6');
        },
        close: closeExternalColorPicker
    };

    function applyLightMode(isLight) {
        const themeColorMeta = document.querySelector('meta[name="theme-color"]');
        const statusBarMeta = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
        if (isLight) {
            document.body.classList.add('light-mode');
            if (themeColorMeta) themeColorMeta.setAttribute('content', '#e2e8f0');
            if (statusBarMeta) statusBarMeta.setAttribute('content', 'default');
        } else {
            document.body.classList.remove('light-mode');
            if (themeColorMeta) themeColorMeta.setAttribute('content', '#0f1015');
            if (statusBarMeta) statusBarMeta.setAttribute('content', 'black-translucent');
        }
        document.querySelectorAll('.theme-mode-btn').forEach(btn => {
            btn.classList.toggle('active', (btn.dataset.theme === 'light') === isLight);
        });
        updateGliders();
        requestAnimationFrame(() => updateGliders());
        setTimeout(updateGliders, 50);
    }

    function setThemeMode(mode) {
        triggerVibration();
        const isLight = (mode === 'light');
        applyLightMode(isLight);
        localStorage.setItem(KEY_LIGHT_MODE, isLight ? 'true' : 'false');
    }

    function setPercentageMode(mode) {
        triggerVibration();
        percentMode = mode || 'commercial';
        localStorage.setItem(KEY_PERCENT_MODE, percentMode);
        document.querySelectorAll('.percent-mode-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.percent === percentMode);
        });
        updateGliders();
    }

    function resetAllSettings() {
        triggerVibration();
        
        localStorage.removeItem(KEY_THEME_COLOR);
        localStorage.removeItem(KEY_LIGHT_MODE);
        localStorage.removeItem(KEY_TAX_RATES);
        localStorage.removeItem(KEY_RATES);
        localStorage.removeItem(KEY_RATES_TIME);
        localStorage.removeItem(KEY_DECIMALS);
        localStorage.removeItem(KEY_HAPTIC);
        localStorage.removeItem(KEY_PERCENT_MODE);
        localStorage.removeItem(KEY_CURRENCY_FROM);
        localStorage.removeItem(KEY_CURRENCY_TO);
        localStorage.removeItem(KEY_TAX_EXCLUDED);
        localStorage.removeItem(KEY_FONT_STYLE);
        localStorage.removeItem(KEY_LANG);
        localStorage.removeItem(KEY_CATEGORY_BUBBLE);
        // 一併清除使用者自訂的 Gemini API Key，回復使用內建預設 Key
        localStorage.removeItem('calc_gemini_api_key');
        localStorage.removeItem('bCalc_gemini_api_key');
        localStorage.removeItem('calc_ai_key_intro_seen'); // 重設後下次開啟 AI 辨識重新彈出金鑰說明視窗
        localStorage.removeItem(KEY_AI_SCAN_ENABLED);
        applyAiScanVisibility(true);
        localStorage.removeItem(KEY_MEMORY);
        CalcStore.set('memoryValue', 0, { force: true });
        const geminiKeyInput = document.getElementById('ai-gemini-key-input');
        if (geminiKeyInput) geminiKeyInput.value = '';
        if (typeof window.updateGeminiKeyUI === 'function') window.updateGeminiKeyUI();
        isCategoryBubbleEnabled = true;
        updateCategorySummaryVisibility();

        localStorage.removeItem(KEY_EXCEL_SETTINGS);
        excelExportConfig = { ...DEFAULT_EXCEL_CONFIG };
        syncExcelSettingsUI();

        localStorage.removeItem(KEY_LARGE_NUMBER_FORMAT);
        largeNumberFormat = 'full';
        document.querySelectorAll('.number-format-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.format === 'full');
        });

        decimals = 2;
        document.getElementById('decimal-display').textContent = decimals;

        document.getElementById('haptic-toggle').checked = true;
        const catToggle = document.getElementById('category-bubble-toggle');
        if (catToggle) catToggle.checked = true;
        applyLightMode(false);

        isTaxExcluded = false;

        setLanguage('en');
        setFontStyle('business');

        customTaxRates = {...DEFAULT_TAX_RATES};
        Object.keys(customTaxRates).forEach(k => {
            const el = document.getElementById(`tax-input-${k}`);
            if (el) el.value = customTaxRates[k];
        });

        localStorage.removeItem(KEY_KEYBOARD_LAYOUT);
        localStorage.removeItem(KEY_KEYBOARD_GRID);
        localStorage.removeItem(KEY_KEYBOARD_LAYOUT_LANDSCAPE);
        localStorage.removeItem(KEY_KEYBOARD_GRID_LANDSCAPE);
        localStorage.removeItem('bCalc_keyboard_snapshots');
        if (typeof window.switchSnapshotForMode === 'function' && window.ModeManager && typeof window.ModeManager.getMode === 'function') {
            window.switchSnapshotForMode(window.ModeManager.getMode());
        }
        syncKeyboardState();
        updateGridCols();
        renderMainKeyboard();

        baseRateCurrency = "USD";
        document.getElementById('custom-color-menu').classList.remove('show');

        currentFrom = "TWD";
        currentTo = "TWD";
        selectCurrency('from', currentFrom, flags[currentFrom]);
        selectCurrency('to', currentTo, flags[currentTo]);

        detectLocationCurrency(true).then(() => {
            checkSameCurrency();
            updateDisplay();
        });

        renderThemePalette();
        fetchRates(true);
        updateDisplay();

        const wasSettingsOpen = document.getElementById('settings-menu')?.classList.contains('show');
        closeAllMenus();
        if (wasSettingsOpen) {
            const settingsMenu = document.getElementById('settings-menu');
            if (settingsMenu) {
                settingsMenu.classList.add('show');
                updateMenuOpenState();
                setTimeout(updateGliders, 50);
            }
        }
        showToastMsg(I18N[currentLang].toastSettingsReset);
    }

    function updateGridCols() {
        const config = GRID_CONFIGS[currentKeyboardGrid] || GRID_CONFIGS['4x5'];
        const cols = config.cols;
        const totalKeys = currentKeyboardLayout.length;
        const rows = Math.max(1, Math.ceil(totalKeys / cols));

        const mainKb = document.getElementById('main-keyboard');
        const customKb = document.getElementById('custom-keyboard-grid');
        if (mainKb) {
            mainKb.style.setProperty('--grid-cols', cols);
            mainKb.style.setProperty('--grid-rows', rows);
        }
        if (customKb) {
            customKb.style.setProperty('--grid-cols', cols);
            customKb.style.setProperty('--grid-rows', rows);
        }

        const wrapper = document.getElementById('keyboard-custom-wrapper');
        if (wrapper) {
            wrapper.dataset.grid = currentKeyboardGrid;
        }

        const shelfLabel = document.getElementById('grid-shelf-label');
        if (shelfLabel) {
            const baseText = (I18N[currentLang] && I18N[currentLang].gridShelfTitle) || "當前鍵盤";
            shelfLabel.textContent = `${baseText} (${currentKeyboardGrid})`;
        }

        document.querySelectorAll('.grid-preset-btn').forEach(btn => {
            if (btn.dataset.grid === currentKeyboardGrid) btn.classList.add('active');
            else btn.classList.remove('active');
        });

        updateGliders();
    }

    const EXTENDED_KEY_POOL = [
        'clear', 'backspace', 'percent', 'divide',
        'num_7', 'num_8', 'num_9', 'multiply',
        'num_4', 'num_5', 'num_6', 'subtract',
        'num_1', 'num_2', 'num_3', 'add',
        'paren', 'num_0', 'dot', 'equal',
        'double_zero', 'plus_minus', 'tax_plus', 'tax_minus'
    ];

    function setGridPreset(gridKey) {
        if (!GRID_CONFIGS[gridKey]) return;
        triggerVibration();
        currentKeyboardGrid = gridKey;
        saveKeyboardGrid(currentKeyboardGrid, activeEditOrientation);

        if (PRESET_DEFAULT_LAYOUTS[gridKey]) {
            currentKeyboardLayout = [...PRESET_DEFAULT_LAYOUTS[gridKey]];
        } else {
            const targetCount = GRID_CONFIGS[gridKey].total;
            if (currentKeyboardLayout.length > targetCount) {
                currentKeyboardLayout = currentKeyboardLayout.slice(0, targetCount);
            } else if (currentKeyboardLayout.length < targetCount) {
                while (currentKeyboardLayout.length < targetCount) {
                    const nextKey = DEFAULT_KEYBOARD_LAYOUT[currentKeyboardLayout.length] || 'blank';
                    currentKeyboardLayout.push(nextKey);
                }
            }
        }

        const maxAllowed = GRID_CONFIGS[gridKey].total || 40;
        if (currentKeyboardLayout.length > maxAllowed) {
            currentKeyboardLayout = currentKeyboardLayout.slice(0, maxAllowed);
        }

        saveKeyboardLayout(currentKeyboardLayout, activeEditOrientation);
        pushUndoState();
        updateGridCols();
        renderCustomKeyboard();
        renderMainKeyboard();

        const customKb = document.getElementById('custom-keyboard-grid');
        if (customKb) {
            customKb.classList.remove('is-morphing');
            void customKb.offsetWidth;
            customKb.classList.add('is-morphing');
            setTimeout(() => {
                if (customKb) customKb.classList.remove('is-morphing');
            }, 260);
        }
    }

    /* ─── ↩ / ↪ 鍵盤自訂 Undo (復原) & Redo (重做) 歷史紀錄引擎 ─── */
    let undoStack = [];
    let redoStack = [];

    function pushUndoState() {
        const state = {
            layout: [...currentKeyboardLayout],
            grid: currentKeyboardGrid,
            orientation: activeEditOrientation
        };
        // 避免連續重複壓入同一個狀態
        if (undoStack.length > 0) {
            const lastState = undoStack[undoStack.length - 1];
            if (lastState.orientation === state.orientation &&
                lastState.grid === state.grid &&
                JSON.stringify(lastState.layout) === JSON.stringify(state.layout)) {
                return;
            }
        }
        undoStack.push(state);
        if (undoStack.length > 40) undoStack.shift(); // 限制最多 40 步歷史
        redoStack = []; // 清空重做堆疊
        updateUndoRedoUI();
    }

    function updateUndoRedoUI() {
        const undoBtn = document.getElementById('btn-keyboard-undo');
        const redoBtn = document.getElementById('btn-keyboard-redo');
        if (undoBtn) {
            if (undoStack.length > 1) {
                undoBtn.classList.remove('disabled');
            } else {
                undoBtn.classList.add('disabled');
            }
        }
        if (redoBtn) {
            if (redoStack.length > 0) {
                redoBtn.classList.remove('disabled');
            } else {
                redoBtn.classList.add('disabled');
            }
        }
    }

    function performUndo() {
        if (undoStack.length <= 1) return;
        triggerVibration();
        const currentState = undoStack.pop();
        redoStack.push(currentState);

        const targetState = undoStack[undoStack.length - 1];
        activeEditOrientation = targetState.orientation;
        currentKeyboardGrid = targetState.grid;
        currentKeyboardLayout = [...targetState.layout];

        saveKeyboardGrid(currentKeyboardGrid, activeEditOrientation);
        saveKeyboardLayout(currentKeyboardLayout, activeEditOrientation);

        updateOrientationModeBtnsUI();
        updateGridCols();
        renderCustomKeyboard();
        renderMainKeyboard();
        updateUndoRedoUI();
    }

    function performRedo() {
        if (redoStack.length === 0) return;
        triggerVibration();
        const targetState = redoStack.pop();
        undoStack.push(targetState);

        activeEditOrientation = targetState.orientation;
        currentKeyboardGrid = targetState.grid;
        currentKeyboardLayout = [...targetState.layout];

        saveKeyboardGrid(currentKeyboardGrid, activeEditOrientation);
        saveKeyboardLayout(currentKeyboardLayout, activeEditOrientation);

        updateOrientationModeBtnsUI();
        updateGridCols();
        renderCustomKeyboard();
        renderMainKeyboard();
        updateUndoRedoUI();
    }

    function getKeyLabel(keyId) {
        if (typeof I18N !== 'undefined' && I18N[currentLang] && I18N[currentLang].keyLabels && I18N[currentLang].keyLabels[keyId]) {
            return I18N[currentLang].keyLabels[keyId];
        }
        const def = KEY_DEFINITIONS[keyId];
        return def ? (def.name || def.label || keyId) : keyId;
    }

    function generateKeyElement(keyId, index = -1, isPool = false) {
        const def = KEY_DEFINITIONS[keyId] || KEY_DEFINITIONS['blank'];
        const btn = document.createElement('button');
        btn.className = `key ${def.type || ''}`.trim();
        btn.dataset.keyId = keyId;
        if (def.action) btn.dataset.action = def.action;
        if (def.param !== undefined && def.param !== null) btn.dataset.param = def.param;
        btn.setAttribute('aria-label', getKeyLabel(keyId));
        if (index >= 0) btn.dataset.index = index;

        if (def.customHTML) {
            btn.innerHTML = def.customHTML;
        } else if (def.icon && ICONS[def.icon]) {
            btn.innerHTML = ICONS[def.icon];
        } else if (def.label) {
            btn.innerHTML = `<span class="key-text">${def.label}</span>`;
        }

        return btn;
    }

    function renderMainKeyboard() {
        const config = GRID_CONFIGS[currentKeyboardGrid] || GRID_CONFIGS['4x5'];
        const cols = config.cols;

        // 計算實際有效佈局（自動縮減末尾整列空白，避免浪費下方空間）
        let activeLayout = [...currentKeyboardLayout];
        while (activeLayout.length > cols) {
            const lastRow = activeLayout.slice(-cols);
            if (lastRow.every(k => k === 'blank')) {
                activeLayout = activeLayout.slice(0, -cols);
            } else {
                break;
            }
        }

        const activeRows = Math.max(1, Math.ceil(activeLayout.length / cols));
        const keyboardEl = document.getElementById('main-keyboard');
        if (!keyboardEl) return;
        keyboardEl.style.setProperty('--grid-cols', cols);
        keyboardEl.style.setProperty('--grid-rows', activeRows);
        keyboardEl.innerHTML = '';
        activeLayout.forEach((keyId, idx) => {
            const btn = generateKeyElement(keyId, idx);
            keyboardEl.appendChild(btn);
        });

        keyboardEl.querySelectorAll('.key').forEach(btn => {
            if (btn.dataset.action === 'backspace') {
                attachBackspaceRepeat(btn);
            } else {
                attachSmartTap(btn, (e) => instantInput(e, btn.dataset.action, btn.dataset.param), { activeClass: 'active' });
            }
        });

        // 根據鍵盤中是否有 sin/cos/tan 決定 DEG/RAD 指示器是否顯示
        updateTrigModeIndicatorVisibility(activeLayout);
    }

    /* ⌫ 長按 Backspace 連續高速刪除引擎 */
    function attachBackspaceRepeat(btn) {
        let repeatTimeout = null;
        let repeatInterval = null;
        let startX = 0, startY = 0;
        let isPressed = false;

        const stopRepeat = () => {
            if (repeatTimeout) {
                clearTimeout(repeatTimeout);
                repeatTimeout = null;
            }
            if (repeatInterval) {
                clearInterval(repeatInterval);
                repeatInterval = null;
            }
            if (isPressed) {
                isPressed = false;
                btn.classList.remove('active');
            }
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            window.removeEventListener('pointercancel', onCancel);
        };

        const onMove = (e) => {
            if (!isPressed) return;
            const dist = Math.hypot(e.clientX - startX, e.clientY - startY);
            if (dist > 14) {
                stopRepeat();
            }
        };

        const onUp = () => stopRepeat();
        const onCancel = () => stopRepeat();

        btn.addEventListener('pointerdown', (e) => {
            if (e.button !== undefined && e.button !== 0) return;
            if (e.cancelable) e.preventDefault();
            isPressed = true;
            startX = e.clientX;
            startY = e.clientY;
            btn.classList.add('active');

            // 1. 首次點擊立即刪除一個字符（零延遲即時反饋）
            instantInput(e, 'backspace');

            // 2. 監聽全域指標移動與釋放
            window.addEventListener('pointermove', onMove, { passive: true });
            window.addEventListener('pointerup', onUp);
            window.addEventListener('pointercancel', onCancel);

            // 3. 長按延遲 360ms 後開啟高頻連續刪除（每 65ms 刪除一格，直至回歸 0）
            repeatTimeout = setTimeout(() => {
                repeatInterval = setInterval(() => {
                    if (currentInput === "0" && isEvaluated) {
                        stopRepeat();
                        return;
                    }
                    instantInput(null, 'backspace');
                    if (currentInput === "0") {
                        stopRepeat();
                    }
                }, 65);
            }, 360);
        });

        btn.addEventListener('contextmenu', (e) => e.preventDefault());
    }

    let activePoolCategory = 'all';

    function renderCustomKeyboard() {
        updateGridCols();
        const gridEl = document.getElementById('custom-keyboard-grid');
        if (!gridEl) return;
        gridEl.innerHTML = '';
        currentKeyboardLayout.forEach((keyId, idx) => {
            const btn = generateKeyElement(keyId, idx);
            // 擬真隨機抖動：隨機分配 4 種不同角度與週期的抖動軌道，並帶入負 delay 徹底錯開全體時間軸
            const jiggleTrack = `jiggle-track-${(idx % 4) + 1}`;
            btn.classList.add(jiggleTrack);
            // 採用多段式負時間差（animation-delay），消除機械同步感
            const delays = ['-0.08s', '-0.17s', '-0.23s', '-0.04s', '-0.19s', '-0.12s', '-0.27s', '-0.02s'];
            btn.style.animationDelay = delays[idx % delays.length];
            gridEl.appendChild(btn);
        });
    }

    function renderKeyPool(category = 'all', withMorph = false) {
        const poolEl = document.getElementById('key-pool-scroll');
        const sidePoolEl = document.getElementById('side-pool-scroll');
        if (!poolEl) return;
        poolEl.innerHTML = '';
        if (sidePoolEl) sidePoolEl.innerHTML = '';
        activePoolCategory = category;

        const allKeys = Object.keys(KEY_DEFINITIONS);
        const filteredKeys = allKeys.filter(keyId => {
            const def = KEY_DEFINITIONS[keyId];
            return category === 'all' || def.category === category;
        });

        // 1. 渲染下方全寬主按鍵庫
        filteredKeys.forEach(keyId => {
            const item = document.createElement('div');
            item.className = 'pool-key-item';
            item.dataset.poolKeyId = keyId;

            const keyBtn = generateKeyElement(keyId, -1, true);
            item.appendChild(keyBtn);

            const label = document.createElement('span');
            label.className = 'pool-key-label';
            label.textContent = getKeyLabel(keyId);
            item.appendChild(label);

            poolEl.appendChild(item);
        });

        // 2. 渲染右上側邊精選按鍵庫 (依規格動態配置 4~8 顆高頻候選鍵)
        if (sidePoolEl) {
            const quickCandidates = ['equal', 'clear', 'backspace', 'add', 'subtract', 'multiply', 'divide', 'percent', 'plus_minus', 'paren', 'mem_recall', 'sqrt', 'square', 'tax_plus', 'tax_minus'];
            const sideKeys = quickCandidates.filter(k => filteredKeys.includes(k));
            const finalSideKeys = (sideKeys.length >= 4 ? sideKeys : filteredKeys).slice(0, 8);

            finalSideKeys.forEach(keyId => {
                const item = document.createElement('div');
                item.className = 'pool-key-item';
                item.dataset.poolKeyId = keyId;

                const keyBtn = generateKeyElement(keyId, -1, true);
                item.appendChild(keyBtn);

                const label = document.createElement('span');
                label.className = 'pool-key-label';
                label.textContent = getKeyLabel(keyId);
                item.appendChild(label);

                sidePoolEl.appendChild(item);
            });
        }

        if (withMorph) {
            poolEl.classList.remove('is-morphing');
            if (sidePoolEl) sidePoolEl.classList.remove('is-morphing');
            void poolEl.offsetWidth;
            poolEl.classList.add('is-morphing');
            if (sidePoolEl) sidePoolEl.classList.add('is-morphing');
            setTimeout(() => {
                if (poolEl) poolEl.classList.remove('is-morphing');
                if (sidePoolEl) sidePoolEl.classList.remove('is-morphing');
            }, 260);
        }
    }

    function updateOrientationModeBtnsUI() {
        document.querySelectorAll('.orientation-mode-selector .mode-btn').forEach(btn => {
            if (btn.dataset.orientation === activeEditOrientation) {
                btn.classList.add('active');
            } else {
                btn.classList.remove('active');
            }
        });
    }

    function openKeyboardCustomizer() {
        activeEditOrientation = isLandscapeMode() ? 'landscape' : 'portrait';
        updateOrientationModeBtnsUI();
        syncKeyboardState(activeEditOrientation);
        if (typeof updateSnapshotUI === 'function') updateSnapshotUI(activeEditOrientation);
        undoStack = [];
        redoStack = [];
        pushUndoState();
        updateGridCols();
        renderCustomKeyboard();
        renderKeyPool(activePoolCategory, false);
        navigateSubMenu('settings-menu', 'keyboard-settings-menu', 'forward');
        requestAnimationFrame(() => updateGliders());
        setTimeout(updateGliders, 60);
    }

    function setupKeyboardDragDrop() {
        const menuEl = document.getElementById('keyboard-settings-menu');
        const gridEl = document.getElementById('custom-keyboard-grid');
        const poolEl = document.getElementById('key-pool-scroll');
        const sidePoolEl = document.getElementById('side-pool-scroll');
        const poolDropTarget = document.getElementById('pool-drop-target');
        const sidePoolTarget = document.getElementById('side-pool-section');
        const gridContainer = document.querySelector('.custom-grid-container');
        if (!menuEl || !gridEl || !poolEl || !gridContainer) return;

        // 移除可能殘留在 gridContainer 內的舊指示器
        const oldGridIndicator = gridContainer.querySelector('.grid-slot-indicator');
        if (oldGridIndicator) oldGridIndicator.remove();

        // 建立或取得專屬的網格槽位指示器 (直接置於 document.body，確保 fixed 視口座標 1:1 精準貼合，絕無位移偏差)
        let indicatorEl = document.querySelector('body > .grid-slot-indicator');
        if (!indicatorEl) {
            indicatorEl = document.createElement('div');
            indicatorEl.className = 'grid-slot-indicator';
            document.body.appendChild(indicatorEl);
        }

        let dragState = null;
        let dragRaf = null;

        const updateLiveShifts = (hoverIdx) => {
            if (!dragState || dragState.isFinalizing) return;
            const { isFromGrid, sourceIndex, gridKeys, slotRects, indicatorEl } = dragState;
            const N = slotRects.length;

            if (isFromGrid) {
                gridKeys.forEach((keyEl, i) => {
                    keyEl.classList.add('is-shifting');

                    if (i === sourceIndex) {
                        // 被拿起的原按鍵淡出隱藏
                        keyEl.style.opacity = '0';
                        keyEl.style.visibility = 'hidden';
                        keyEl.style.transform = 'translate3d(0, 0, 0)';
                    } else {
                        // 順延推擠挪位預覽 (Push & Reflow)
                        let targetSlot = i;
                        if (hoverIdx >= 0 && hoverIdx !== sourceIndex) {
                            if (sourceIndex < hoverIdx && i > sourceIndex && i <= hoverIdx) {
                                targetSlot = i - 1;
                            } else if (sourceIndex > hoverIdx && i >= hoverIdx && i < sourceIndex) {
                                targetSlot = i + 1;
                            }
                        }

                        if (targetSlot !== i && targetSlot >= 0 && targetSlot < N) {
                            const dx = slotRects[targetSlot].left - slotRects[i].left;
                            const dy = slotRects[targetSlot].top - slotRects[i].top;
                            keyEl.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
                            keyEl.style.opacity = '1';
                            keyEl.style.visibility = 'visible';
                        } else {
                            keyEl.style.transform = 'translate3d(0, 0, 0)';
                            keyEl.style.opacity = '1';
                            keyEl.style.visibility = 'visible';
                        }
                    }
                });
            } else {
                if (hoverIdx < 0 || hoverIdx >= N) {
                    // 未懸停於網格上，全部按鍵回到初始原位
                    gridKeys.forEach(keyEl => {
                        keyEl.classList.add('is-shifting');
                        keyEl.style.transform = 'translate3d(0, 0, 0)';
                        keyEl.style.opacity = '1';
                        keyEl.style.visibility = 'visible';
                    });
                    if (indicatorEl) indicatorEl.classList.remove('active');
                    return;
                }

                // 從庫存區拖入網格：智慧空白格定向吸收動態讓位
                let targetBlankIdx = -1;
                let minDistToBlank = Infinity;
                currentKeyboardLayout.forEach((kId, idx) => {
                    if (kId === 'blank') {
                        const dist = Math.abs(idx - hoverIdx);
                        if (dist < minDistToBlank) {
                            minDistToBlank = dist;
                            targetBlankIdx = idx;
                        }
                    }
                });

                gridKeys.forEach((keyEl, i) => {
                    keyEl.classList.add('is-shifting');

                    if (targetBlankIdx !== -1) {
                        if (targetBlankIdx > hoverIdx) {
                            // 空白格在落點後方：[hoverIdx ... targetBlankIdx-1] 往後順延挪移一格讓出 hoverIdx 槽位
                            if (i >= hoverIdx && i < targetBlankIdx) {
                                const targetSlot = i + 1;
                                const dx = slotRects[targetSlot].left - slotRects[i].left;
                                const dy = slotRects[targetSlot].top - slotRects[i].top;
                                keyEl.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
                                keyEl.style.opacity = '1';
                                keyEl.style.visibility = 'visible';
                            } else if (i === targetBlankIdx) {
                                keyEl.style.transform = 'translate3d(0, 0, 0)';
                                keyEl.style.opacity = '0';
                                keyEl.style.visibility = 'hidden';
                            } else {
                                keyEl.style.transform = 'translate3d(0, 0, 0)';
                                keyEl.style.opacity = '1';
                                keyEl.style.visibility = 'visible';
                            }
                        } else if (targetBlankIdx < hoverIdx) {
                            // 空白格在落點前方：[targetBlankIdx+1 ... hoverIdx] 往前順延挪移一格讓出 hoverIdx 槽位
                            if (i > targetBlankIdx && i <= hoverIdx) {
                                const targetSlot = i - 1;
                                const dx = slotRects[targetSlot].left - slotRects[i].left;
                                const dy = slotRects[targetSlot].top - slotRects[i].top;
                                keyEl.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
                                keyEl.style.opacity = '1';
                                keyEl.style.visibility = 'visible';
                            } else if (i === targetBlankIdx) {
                                keyEl.style.transform = 'translate3d(0, 0, 0)';
                                keyEl.style.opacity = '0';
                                keyEl.style.visibility = 'hidden';
                            } else {
                                keyEl.style.transform = 'translate3d(0, 0, 0)';
                                keyEl.style.opacity = '1';
                                keyEl.style.visibility = 'visible';
                            }
                        } else {
                            // 正好移到空白格上：直接讓出該格
                            keyEl.style.transform = 'translate3d(0, 0, 0)';
                            keyEl.style.opacity = '1';
                            keyEl.style.visibility = 'visible';
                        }
                    } else {
                        // 無空白格時：不擠掉最後一顆鍵，僅高亮目標槽位作為直接替換預覽
                        keyEl.style.transform = 'translate3d(0, 0, 0)';
                        keyEl.style.opacity = '1';
                        keyEl.style.visibility = 'visible';
                    }
                });
            }

            // 統一更新預期槽位虛線指示器 (完全貼合目標槽位，絕無偏移)
            if (indicatorEl) {
                if (hoverIdx >= 0 && hoverIdx < N) {
                    const targetRect = slotRects[hoverIdx];
                    indicatorEl.style.width = `${targetRect.width}px`;
                    indicatorEl.style.height = `${targetRect.height}px`;
                    indicatorEl.style.borderRadius = window.getComputedStyle(gridKeys[hoverIdx]).borderRadius || '50%';
                    indicatorEl.style.transform = `translate3d(${targetRect.left}px, ${targetRect.top}px, 0)`;
                    indicatorEl.classList.add('active');
                } else {
                    indicatorEl.classList.remove('active');
                }
            }
        };

        const processPointerMove = () => {
            if (!dragState || dragState.isFinalizing) return;
            const { floatingEl, keyRect, offsetX, offsetY, slotCenters, slotRects, gridRect, isFromGrid, pendingEvent, touchLiftY } = dragState;
            if (!pendingEvent) return;

            const targetX = pendingEvent.clientX - keyRect.width / 2 - offsetX;
            const targetY = pendingEvent.clientY - keyRect.height / 2 - offsetY;

            dragState.lastTargetX = targetX;
            dragState.lastTargetY = targetY;

            // 純 GPU 合成位移，零 Reflow，維持 1:1 自然大小不放大
            floatingEl.style.transform = `translate3d(${targetX}px, ${targetY}px, 0) scale(1)`;

            // 以真實觸控/游標點（含 touchLiftY 微調）作為碰撞判定核心
            const pointerX = pendingEvent.clientX;
            const pointerY = pendingEvent.clientY - touchLiftY;
            
            // 判定是否拖出網格 (適度擴張碰撞感應區 32px，使邊界滑動極致靈敏)
            const isOutsideGrid = (pointerX < gridRect.left - 32 || pointerX > gridRect.right + 32 || pointerY < gridRect.top - 32 || pointerY > gridRect.bottom + 32);
            let hoveredIndex = -1;

            if (!isOutsideGrid && slotCenters && slotCenters.length > 0) {
                let minDistance = Infinity;
                let closestIdx = -1;

                for (let idx = 0; idx < slotCenters.length; idx++) {
                    const center = slotCenters[idx];
                    const dist = Math.hypot(pointerX - center.x, pointerY - center.y);
                    if (dist < minDistance) {
                        minDistance = dist;
                        closestIdx = idx;
                    }
                }

                const slotW = slotRects[0] ? slotRects[0].width : 40;
                // 擴大感應半徑至槽位寬度的 1.8 倍，並導入 15% Hysteresis 遲滯防抖
                if (minDistance <= slotW * 1.8 && closestIdx >= 0) {
                    const prevIdx = dragState.currentHoverIndex;
                    if (prevIdx >= 0 && prevIdx < slotCenters.length && closestIdx !== prevIdx) {
                        const prevCenter = slotCenters[prevIdx];
                        const curSlotDist = Math.hypot(pointerX - prevCenter.x, pointerY - prevCenter.y);
                        hoveredIndex = (minDistance < curSlotDist * 0.85) ? closestIdx : prevIdx;
                    } else {
                        hoveredIndex = closestIdx;
                    }
                } else {
                    hoveredIndex = isFromGrid ? dragState.sourceIndex : -1;
                }
            }

            if (isOutsideGrid && isFromGrid) {
                if (poolDropTarget) poolDropTarget.classList.add('is-drop-active');
                if (sidePoolTarget) sidePoolTarget.classList.add('is-drop-active');
                dragState.isOverPool = true;
                hoveredIndex = -1;
            } else {
                if (poolDropTarget) poolDropTarget.classList.remove('is-drop-active');
                if (sidePoolTarget) sidePoolTarget.classList.remove('is-drop-active');
                dragState.isOverPool = false;
            }

            if (hoveredIndex !== dragState.lastHoverIndex) {
                if (hoveredIndex >= 0) triggerVibration(false);
                dragState.lastHoverIndex = hoveredIndex;
            }
            dragState.currentHoverIndex = hoveredIndex;

            updateLiveShifts(hoveredIndex);
        };

        const onPointerMove = (e) => {
            if (!dragState || dragState.isFinalizing) return;
            dragState.pendingEvent = e;
            processPointerMove();
        };

        const onPointerDown = (e) => {
            if (e.button && e.button !== 0) return;
            if (dragState) return;

            const targetKey = e.target.closest('.custom-keyboard-grid .key, .pool-key-item');
            if (!targetKey) return;

            const isFromGrid = targetKey.classList.contains('key') && targetKey.parentElement === gridEl;
            const keyId = isFromGrid ? targetKey.dataset.keyId : targetKey.dataset.poolKeyId;
            if (!keyId) return;

            e.preventDefault();
            triggerVibration(false);

            const sourceIndex = isFromGrid ? parseInt(targetKey.dataset.index) : -1;
            const keyBtn = targetKey.classList.contains('key') ? targetKey : targetKey.querySelector('.key') || targetKey;
            const keyRect = keyBtn.getBoundingClientRect();
            const containerRect = gridContainer.getBoundingClientRect();
            const gridRect = gridEl.getBoundingClientRect();

            // 快取當前網格所有按鍵槽位的邊界與中心座標
            const gridKeys = Array.from(gridEl.querySelectorAll('.key'));
            const slotRects = gridKeys.map(k => k.getBoundingClientRect());
            const slotCenters = slotRects.map(r => ({
                x: r.left + r.width / 2,
                y: r.top + r.height / 2
            }));

            const isTouch = (e.pointerType === 'touch');
            const touchLiftY = isTouch ? 22 : 0;
            const initialX = keyRect.left;
            const initialY = keyRect.top;

            // 建立跟隨手指的高性能懸浮拖曳按鍵 (固定 top:0, left:0，精確鎖定網格按鍵尺寸 1:1)
            const targetSize = Math.round(keyRect.width) || 40;
            const floatingEl = generateKeyElement(keyId);
            floatingEl.classList.add('is-dragging');
            floatingEl.style.setProperty('--drag-size', `${targetSize}px`);
            floatingEl.style.position = 'fixed';
            floatingEl.style.left = '0px';
            floatingEl.style.top = '0px';
            floatingEl.style.width = `${targetSize}px`;
            floatingEl.style.height = `${targetSize}px`;
            floatingEl.style.maxWidth = `${targetSize}px`;
            floatingEl.style.maxHeight = `${targetSize}px`;
            floatingEl.style.minWidth = `${targetSize}px`;
            floatingEl.style.minHeight = `${targetSize}px`;
            floatingEl.style.transform = `translate3d(${initialX}px, ${initialY}px, 0) scale(1)`;
            floatingEl.style.zIndex = '999999';
            floatingEl.style.pointerEvents = 'none';
            floatingEl.style.margin = '0';
            document.body.appendChild(floatingEl);

            if (isFromGrid) {
                targetKey.classList.add('is-placeholder');
            }

            gridEl.classList.add('is-dragging-active');

            dragState = {
                keyId,
                isFromGrid,
                sourceIndex,
                sourceEl: targetKey,
                floatingEl,
                indicatorEl,
                gridContainer,
                containerRect,
                gridRect,
                gridEl,
                gridKeys,
                slotRects,
                slotCenters,
                keyRect,
                touchLiftY,
                offsetX: e.clientX - (keyRect.left + keyRect.width / 2),
                offsetY: e.clientY - (keyRect.top + keyRect.height / 2) + touchLiftY,
                lastTargetX: initialX,
                lastTargetY: initialY,
                currentHoverIndex: isFromGrid ? sourceIndex : -1,
                lastHoverIndex: isFromGrid ? sourceIndex : -1,
                isOverPool: false,
                isFinalizing: false,
                pendingEvent: e,
                pointerId: e.pointerId
            };

            window.addEventListener('pointermove', onPointerMove, { passive: true });
            window.addEventListener('pointerup', onPointerUp);
            window.addEventListener('pointercancel', onPointerUp);
            
            // 立即執行一次滑動座標更新與讓位判定
            processPointerMove();
        };

        const onPointerUp = (e) => {
            if (!dragState || dragState.isFinalizing) return;
            dragState.isFinalizing = true;

            if (dragRaf) {
                cancelAnimationFrame(dragRaf);
                dragRaf = null;
            }

            const { keyId, isFromGrid, sourceIndex, sourceEl, floatingEl, indicatorEl, gridKeys, slotRects, currentHoverIndex, isOverPool, lastTargetX, lastTargetY } = dragState;

            window.removeEventListener('pointermove', onPointerMove);
            window.removeEventListener('pointerup', onPointerUp);
            window.removeEventListener('pointercancel', onPointerUp);

            try {
                sourceEl.releasePointerCapture(e.pointerId);
            } catch (err) {}

            if (indicatorEl) indicatorEl.classList.remove('active');
            if (poolDropTarget) poolDropTarget.classList.remove('is-drop-active');
            if (sidePoolTarget) sidePoolTarget.classList.remove('is-drop-active');

            const finalizeCleanup = () => {
                if (floatingEl && floatingEl.parentNode) {
                    floatingEl.parentNode.removeChild(floatingEl);
                }
                gridEl.classList.remove('is-dragging-active');
                gridKeys.forEach(k => {
                    k.style.transform = '';
                    k.style.opacity = '';
                    k.style.visibility = '';
                    k.classList.remove('is-placeholder', 'is-shifting');
                });
                dragState = null;
            };

            if (isFromGrid && sourceIndex >= 0) {
                if (isOverPool || currentHoverIndex === -1) {
                    // 拖到底下庫存區：轉化為微光虛線空白格（blank）並彈出提示
                    triggerVibration(true);
                    floatingEl.classList.add('is-discarding');
                    floatingEl.style.transform = `translate3d(${lastTargetX}px, ${lastTargetY + 30}px, 0) scale(0.2)`;
                    setTimeout(() => {
                        currentKeyboardLayout[sourceIndex] = 'blank';
                        saveKeyboardLayout(currentKeyboardLayout, activeEditOrientation);
                        pushUndoState();
                        finalizeCleanup();
                        renderCustomKeyboard();
                        renderMainKeyboard();
                        showToastMsg(I18N[currentLang].toastKeyRemoved);
                    }, 200);
                } else {
                    // 網格內放開：觸發 Spring Drop 吸附動畫，並在動畫前先完成佈局更新以保持畫面連貫
                    const finalIndex = (currentHoverIndex >= 0 && currentHoverIndex < slotRects.length) ? currentHoverIndex : sourceIndex;
                    const destRect = slotRects[finalIndex];

                    floatingEl.classList.add('is-dropping');
                    floatingEl.style.transform = `translate3d(${destRect.left}px, ${destRect.top}px, 0) scale(1)`;
                    triggerVibration(false);

                    if (finalIndex !== sourceIndex) {
                        const [movedKey] = currentKeyboardLayout.splice(sourceIndex, 1);
                        currentKeyboardLayout.splice(finalIndex, 0, movedKey);
                        saveKeyboardLayout(currentKeyboardLayout, activeEditOrientation);
                        pushUndoState();
                    }

                    setTimeout(() => {
                        finalizeCleanup();
                        renderCustomKeyboard();
                        renderMainKeyboard();
                    }, 220);
                }
            } else if (!isFromGrid) {
                // 從庫存拖入網格：觸發吸附動畫並智慧空白格吸收
                if (currentHoverIndex >= 0 && currentHoverIndex < slotRects.length) {
                    const destRect = slotRects[currentHoverIndex];
                    floatingEl.classList.add('is-dropping');
                    floatingEl.style.transform = `translate3d(${destRect.left}px, ${destRect.top}px, 0) scale(1)`;
                    triggerVibration(false);

                    let targetBlankIdx = -1;
                    let minDistToBlank = Infinity;
                    currentKeyboardLayout.forEach((kId, idx) => {
                        if (kId === 'blank') {
                            const dist = Math.abs(idx - currentHoverIndex);
                            if (dist < minDistToBlank) {
                                minDistToBlank = dist;
                                targetBlankIdx = idx;
                            }
                        }
                    });
                    if (targetBlankIdx !== -1 && targetBlankIdx !== currentHoverIndex) {
                        currentKeyboardLayout.splice(targetBlankIdx, 1);
                        currentKeyboardLayout.splice(currentHoverIndex, 0, keyId);
                    } else {
                        currentKeyboardLayout[currentHoverIndex] = keyId;
                    }
                    saveKeyboardLayout(currentKeyboardLayout, activeEditOrientation);
                    pushUndoState();

                    setTimeout(() => {
                        finalizeCleanup();
                        renderCustomKeyboard();
                        renderMainKeyboard();
                    }, 220);
                } else {
                    floatingEl.classList.add('is-discarding');
                    floatingEl.style.transform = `translate3d(${lastTargetX}px, ${lastTargetY + 30}px, 0) scale(0.2)`;
                    setTimeout(() => {
                        finalizeCleanup();
                        renderCustomKeyboard();
                    }, 200);
                }
            }
        };

        gridEl.addEventListener('pointerdown', onPointerDown);
        poolEl.addEventListener('pointerdown', onPointerDown);
        if (sidePoolEl) sidePoolEl.addEventListener('pointerdown', onPointerDown);

        const undoBtn = document.getElementById('btn-keyboard-undo');
        const redoBtn = document.getElementById('btn-keyboard-redo');
        if (undoBtn && !undoBtn.dataset.bound) {
            undoBtn.dataset.bound = 'true';
            attachSmartTap(undoBtn, performUndo);
        }
        if (redoBtn && !redoBtn.dataset.bound) {
            redoBtn.dataset.bound = 'true';
            attachSmartTap(redoBtn, performRedo);
        }
    }

    function setupMainKeyboardLongPress() {
        const keyboardEl = document.getElementById('main-keyboard');
        if (!keyboardEl) return;

        let pressTimer = null;
        let startX = 0, startY = 0;
        const activePointers = new Set();

        const cancelTimer = () => {
            if (pressTimer) {
                clearTimeout(pressTimer);
                pressTimer = null;
            }
        };

        keyboardEl.addEventListener('pointerdown', (e) => {
            activePointers.add(e.pointerId);
            cancelTimer();
            if (activePointers.size > 1) return; // 多點觸控（同時按兩鍵）不觸發長按選單

            const keyBtn = e.target.closest('.key');
            if (!keyBtn) return;
            if (keyBtn.dataset.action === 'backspace') return; // Backspace 專用連續刪除，不觸發鍵盤自訂長按
            if (keyBtn.dataset.action === 'applyTaxAdd' || keyBtn.dataset.action === 'applyTaxSub') {
                // 長按 +TAX / -TAX 鍵快速設定稅率 (Casio SET Mode)
                pressTimer = setTimeout(() => {
                    if (activePointers.size !== 1) return;
                    keyBtn._taxLongPressed = true;
                    keyBtn._suppressSmartTap = true;
                    openQuickTaxModal(currentFrom);
                }, 450);
                return;
            }
            startX = e.clientX;
            startY = e.clientY;

            pressTimer = setTimeout(() => {
                if (activePointers.size !== 1) return;
                triggerVibration(true);
                const settingsMenu = document.getElementById('settings-menu');
                if (settingsMenu && !settingsMenu.classList.contains('show')) {
                    toggleMenu('settings');
                }
                setTimeout(() => {
                    openKeyboardCustomizer();
                }, 200);
            }, 550);
        });

        keyboardEl.addEventListener('pointermove', (e) => {
            if (pressTimer && Math.hypot(e.clientX - startX, e.clientY - startY) > 8) {
                cancelTimer();
            }
        });
        const releasePointer = (e) => {
            activePointers.delete(e.pointerId);
            cancelTimer();
        };
        window.addEventListener('pointerup', releasePointer, true);
        window.addEventListener('pointercancel', releasePointer, true);
        keyboardEl.addEventListener('pointerup', (e) => {
            activePointers.delete(e.pointerId);
            cancelTimer();
            const keyBtn = e.target.closest('.key');
            if (keyBtn && (keyBtn._taxLongPressed || keyBtn._suppressSmartTap)) {
                delete keyBtn._taxLongPressed;
                keyBtn._suppressSmartTap = true;
                setTimeout(() => { delete keyBtn._suppressSmartTap; }, 100);
                e.preventDefault();
                e.stopPropagation();
            }
        }, true);
        keyboardEl.addEventListener('pointercancel', (e) => {
            activePointers.delete(e.pointerId);
            cancelTimer();
            const keyBtn = e.target.closest('.key');
            if (keyBtn) {
                delete keyBtn._taxLongPressed;
                delete keyBtn._suppressSmartTap;
            }
        });
    }

    /* 🔥 修正後的定位檢測與幣別切換機制 */
    async function detectLocationCurrency(isFirstTimeUser) {
        if (!isFirstTimeUser) return;
        let detectedCurrency = null;

        try {
            const data = await getIpLocationData();
            if (data && data.currency && data.currency.code) {
                detectedCurrency = data.currency.code;
            }
        } catch (e) {
            console.warn("API detection failed, trying Local Timezone fallback...");
        }

        if (!detectedCurrency) {
            try {
                const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
                if (tz.includes('Seoul')) detectedCurrency = 'KRW';
                else if (tz.includes('Taipei')) detectedCurrency = 'TWD';
                else if (tz.includes('Tokyo')) detectedCurrency = 'JPY';
                else if (tz.includes('Shanghai') || tz.includes('Chongqing')) detectedCurrency = 'CNY';
                else if (tz.includes('Kuala_Lumpur') || tz.includes('Kuching')) detectedCurrency = 'MYR';
                else if (tz.includes('Singapore')) detectedCurrency = 'SGD';
                else if (tz.includes('Sydney') || tz.includes('Melbourne') || tz.includes('Brisbane') || tz.includes('Perth') || tz.includes('Adelaide') || tz.includes('Darwin') || tz.includes('Hobart') || tz.startsWith('Australia/')) detectedCurrency = 'AUD';
                else if (tz.includes('Ho_Chi_Minh') || tz.includes('Hanoi')) detectedCurrency = 'VND';
                else if (tz.includes('Bangkok')) detectedCurrency = 'THB';
                else if (tz.startsWith('America/')) detectedCurrency = 'USD';
                else if (tz.startsWith('Europe/')) detectedCurrency = 'EUR';
            } catch (e) {}
        }

        if (detectedCurrency && flags[detectedCurrency]) {
            if (detectedCurrency !== 'TWD') {
                // 國外定位：自動將「來源幣別」設為當地幣別，「目標幣別」設為台幣 (TWD)
                currentFrom = detectedCurrency;
                selectCurrency('from', currentFrom, flags[detectedCurrency]);
                currentTo = 'TWD';
                selectCurrency('to', 'TWD', flags['TWD']);
            } else {
                // 國內定位 (台灣)：設為 TWD -> TWD (同幣別模式)
                currentFrom = 'TWD';
                selectCurrency('from', 'TWD', flags['TWD']);
                currentTo = 'TWD';
                selectCurrency('to', 'TWD', flags['TWD']);
                const headerArea = document.getElementById('header-area');
                if (headerArea) setCapsuleCollapsed(true, { animate: false });
            }
            const currName = I18N[currentLang].currencies[detectedCurrency] || detectedCurrency;
            showToastMsg(`${I18N[currentLang].toastLocationSuccess}${currName}`);
        } else {
            showToastMsg(I18N[currentLang].toastLocationFailed);
        }
    }

    const KEY_RATES_TIMESTAMP = 'bCalc_rates_timestamp';

    function updateRateFreshnessUI(nowStr) {
        const lastUpdatedEl = document.getElementById('last-updated');
        if (!lastUpdatedEl) return;
        const tsStr = localStorage.getItem(KEY_RATES_TIMESTAMP);
        const savedTime = localStorage.getItem(KEY_RATES_TIME);
        let isOutdated = false;
        if (tsStr) {
            const ts = parseInt(tsStr, 10);
            if (Date.now() - ts > 24 * 60 * 60 * 1000) {
                isOutdated = true;
            }
        }
        const isOffline = !navigator.onLine;
        const offlineTag = (I18N[currentLang] && I18N[currentLang].offlineAccess) || "\u96E2\u7DDA\u5B58\u53D6";
        const timeLocale = currentLang === 'zh' ? 'zh-TW' : 'en-US';
        let displayTime = nowStr || (savedTime === "Custom" ? I18N[currentLang].customTag : "");
        if (!displayTime && tsStr) {
            try {
                displayTime = new Date(parseInt(tsStr, 10)).toLocaleTimeString(timeLocale, { hour: '2-digit', minute: '2-digit' });
            } catch (e) {}
        }
        if (!displayTime && savedTime && savedTime !== "Custom") {
            displayTime = savedTime;
        }
        if (isOffline) {
            if (displayTime) {
                lastUpdatedEl.textContent = `${offlineTag} (${I18N[currentLang].updatedPrefix}${displayTime})` + (isOutdated ? ' (>24h)' : '');
            } else {
                lastUpdatedEl.textContent = offlineTag + (isOutdated ? ' (>24h)' : '');
            }
        } else {
            if (displayTime) {
                lastUpdatedEl.textContent = `${I18N[currentLang].updatedPrefix}${displayTime}` + (isOutdated ? ' (>24h)' : '');
            } else {
                lastUpdatedEl.textContent = I18N[currentLang].btnRefresh || "REFRESH";
            }
        }
        lastUpdatedEl.classList.toggle('outdated', isOutdated || isOffline);
    }

    /* ========================================================
     * 多來源匯率備援機制 (Fallback Exchange Rates)
     * ======================================================== */
    async function fetchWithTimeout(url, ms = 5000) {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), ms);
        try {
            const res = await fetch(url, { signal: controller.signal });
            return res;
        } finally {
            clearTimeout(timeoutId);
        }
    }

    function validateRates(r, requireFullSet = true) {
        if (!r || typeof r !== 'object') return false;
        const keys = Object.keys(r);
        if (keys.length === 0) return false;
        for (let i = 0; i < keys.length; i++) {
            const val = r[keys[i]];
            if (typeof val !== 'number' || !Number.isFinite(val) || val <= 0) {
                return false;
            }
        }
        if (requireFullSet) {
            if (!('TWD' in r) || keys.length <= 100) {
                return false;
            }
        }
        return true;
    }

    // 來源 A (主力)：open.er-api.com
    async function fetchSourceA() {
        const res = await fetchWithTimeout('https://open.er-api.com/v6/latest/USD', 5000);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        if (json.result !== 'success' || !json.rates || typeof json.rates !== 'object') {
            throw new Error('Invalid payload from Source A');
        }
        const standardRates = { ...json.rates };
        standardRates['USD'] = 1;
        if (!validateRates(standardRates, true)) {
            throw new Error('Validation failed for Source A');
        }
        return { rates: standardRates, source: 'open.er-api', isPartial: false };
    }

    // 來源 B (備援1)：fawazahmed0 currency-api (主網址 + 備用網址)
    async function fetchSourceB() {
        const urls = [
            'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json',
            'https://latest.currency-api.pages.dev/v1/currencies/usd.json'
        ];
        let lastError = null;
        for (const url of urls) {
            try {
                const res = await fetchWithTimeout(url, 5000);
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const json = await res.json();
                if (!json || !json.usd || typeof json.usd !== 'object') {
                    throw new Error('Invalid usd object in Source B');
                }
                const standardRates = { USD: 1 };
                for (const [code, val] of Object.entries(json.usd)) {
                    if (typeof code === 'string' && code.length > 0) {
                        standardRates[code.toUpperCase()] = Number(val);
                    }
                }
                standardRates['USD'] = 1;
                if (!validateRates(standardRates, true)) {
                    throw new Error('Validation failed for Source B');
                }
                return { rates: standardRates, source: 'fawazahmed0', isPartial: false };
            } catch (err) {
                lastError = err;
                console.warn(`[ExchangeRate] Source B sub-URL failed (${url}):`, err && err.message ? err.message : err);
            }
        }
        throw (lastError || new Error('Source B all mirrors failed'));
    }

    // 來源 C (備援2)：frankfurter.dev (約 30 種幣別，不含 USD 與 TWD，需補 USD 並與舊快取合併)
    async function fetchSourceC(currentCachedRates) {
        // 若本機沒有舊快取 (缺少 TWD 等必要全量幣別)，視為失敗不採用
        if (!currentCachedRates || !currentCachedRates.TWD) {
            throw new Error('Source C skipped: No existing cache with TWD');
        }
        const res = await fetchWithTimeout('https://api.frankfurter.dev/v1/latest?base=USD', 5000);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        if (!json || !json.rates || typeof json.rates !== 'object') {
            throw new Error('Invalid rates object in Source C');
        }
        const parsedRates = {};
        for (const [code, val] of Object.entries(json.rates)) {
            parsedRates[code.toUpperCase()] = Number(val);
        }
        parsedRates['USD'] = 1;
        if (!validateRates(parsedRates, false)) {
            throw new Error('Validation failed for Source C');
        }
        // 合併舊快取，不可整包覆蓋
        const mergedRates = { ...(currentCachedRates || {}), ...parsedRates };
        mergedRates['USD'] = 1;
        if (!validateRates(mergedRates, false)) {
            throw new Error('Merged rates validation failed for Source C');
        }
        return { rates: mergedRates, source: 'frankfurter-partial', isPartial: true };
    }

    const fetchRates = throttle(async function(isManual = false) {
        const refreshBtn = document.getElementById('refresh-rate-btn');
        if (isManual) { 
            triggerVibration(); 
            if (refreshBtn) {
                refreshBtn.textContent = "..."; 
                refreshBtn.style.pointerEvents = "none"; 
            }
        }
        
        const savedRates = localStorage.getItem(KEY_RATES);
        if (savedRates) {
            try {
                rates = { ...rates, ...JSON.parse(savedRates) };
                calculateExchange();
                syncRateInputsUI();
            } catch (e) {}
        }
        updateRateFreshnessUI();

        let fetchSuccess = false;
        try {
            if (!navigator.onLine) {
                throw new Error("No internet connection");
            }

            // 依序嘗試 A -> B -> C，前一個成功就停止
            const sources = [
                { name: 'open.er-api', fn: () => fetchSourceA() },
                { name: 'fawazahmed0', fn: () => fetchSourceB() },
                { name: 'frankfurter', fn: () => fetchSourceC(rates) }
            ];

            let successResult = null;
            for (const src of sources) {
                try {
                    successResult = await src.fn();
                    if (successResult && successResult.rates) {
                        break;
                    }
                } catch (srcErr) {
                    console.warn(`[ExchangeRate] Source '${src.name}' failed:`, srcErr && srcErr.message ? srcErr.message : srcErr);
                }
            }

            if (!successResult || !successResult.rates) {
                throw new Error("All exchange rate sources failed");
            }

            // 成功後處理
            rates = successResult.rates;
            localStorage.setItem(KEY_RATES, JSON.stringify(rates));
            localStorage.setItem(KEY_RATES_SOURCE, successResult.source);

            if (successResult.isPartial) {
                // 來源 C (frankfurter-partial)：不更新時間戳記與時間字串，保留舊值以免過期警示 (>24h) 被誤清除
                updateRateFreshnessUI();
            } else {
                // 來源 A 或 B (全量更新)：更新時間戳記與時間字串
                const timeLocale = currentLang === 'zh' ? 'zh-TW' : 'en-US';
                const nowStr = new Date().toLocaleTimeString(timeLocale, { hour: '2-digit', minute: '2-digit' });
                localStorage.setItem(KEY_RATES_TIME, nowStr);
                localStorage.setItem(KEY_RATES_TIMESTAMP, Date.now().toString());
                updateRateFreshnessUI(nowStr);
            }

            calculateExchange();
            syncRateInputsUI();
            fetchSuccess = true;

            if (isManual && refreshBtn) {
                refreshBtn.textContent = "OK";
                refreshBtn.classList.add('success');
                setTimeout(() => {
                    refreshBtn.textContent = I18N[currentLang].btnRefresh;
                    refreshBtn.classList.remove('success');
                    refreshBtn.style.pointerEvents = "auto";
                }, 1000);
            }
        } catch (e) {
            // 三個全部失敗：保留舊快取，不覆蓋 rates 與 localStorage
            updateRateFreshnessUI();
            if (isManual || !navigator.onLine) {
                showToastMsg(I18N[currentLang].toastNoInternet);
            } else {
                showToastMsg(I18N[currentLang].toastOfflineData);
            }
            if (isManual && refreshBtn) {
                refreshBtn.textContent = "OFFLINE";
                refreshBtn.classList.add('error');
                setTimeout(() => {
                    refreshBtn.textContent = I18N[currentLang].btnRefresh;
                    refreshBtn.classList.remove('error');
                    refreshBtn.style.pointerEvents = "auto";
                }, 1000);
            }
        } finally {
            // 確保按鈕狀態一定會恢復（防呆超時保障）
            if (isManual && refreshBtn && refreshBtn.style.pointerEvents === 'none') {
                setTimeout(() => {
                    if (refreshBtn.style.pointerEvents === 'none') {
                        refreshBtn.textContent = I18N[currentLang].btnRefresh;
                        refreshBtn.classList.remove('success', 'error');
                        refreshBtn.style.pointerEvents = "auto";
                    }
                }, 1200);
            }
        }
    }, 2000);

    function initEvents() {
        renderMainKeyboard();
        setupKeyboardDragDrop();
        setupMainKeyboardLongPress();

        /* 🔥 電腦實體鍵盤快捷鍵綁定 */
        window.addEventListener('keydown', (e) => {
            if (e.target.tagName === 'INPUT') return;
            const key = e.key;
            if (key >= '0' && key <= '9') instantInput(null, 'inputNum', key);
            else if (key === '.') instantInput(null, 'inputNum', '.');
            else if (key === '+') instantInput(null, 'inputOperator', '+');
            else if (key === '-') instantInput(null, 'inputOperator', '-');
            else if (key === '*') instantInput(null, 'inputOperator', '×');
            else if (key === '/') instantInput(null, 'inputOperator', '÷');
            else if (key === '%') instantInput(null, 'inputOperator', '%');
            else if (key === '(' || key === ')') instantInput(null, 'inputParenthesis');
            else if (key === 'Enter' || key === '=') instantInput(null, 'evaluateExpr');
            else if (key === 'Backspace') instantInput(null, 'backspace');
            else if (key === 'Escape') instantInput(null, 'clearAll');
        });

        attachSmartTap(document.getElementById('trigger-from'), (e) => toggleDropdown('from', e));
        attachSmartTap(document.getElementById('trigger-to'), (e) => toggleDropdown('to', e));
        attachSmartTap(document.getElementById('btn-swap'), swapCurrencies);

        /* 🔥 TAX 鍵長按快速設定稅率 / 短按切換含未稅模式 */
        const taxBtn = document.getElementById('tax-btn');
        if (taxBtn) {
            let taxBtnTimer = null;
            taxBtn.addEventListener('pointerdown', (e) => {
                e.stopPropagation();
                let startX = e.clientX, startY = e.clientY;
                let didLongPress = false;
                taxBtnTimer = setTimeout(() => {
                    didLongPress = true;
                    openQuickTaxModal(currentFrom);
                }, 420);

                const onUp = (ev) => {
                    if (taxBtnTimer) {
                        clearTimeout(taxBtnTimer);
                        taxBtnTimer = null;
                    }
                    window.removeEventListener('pointerup', onUp);
                    window.removeEventListener('pointercancel', onUp);
                    if (!didLongPress && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 10) {
                        ev.stopPropagation();
                        toggleTaxMode();
                    }
                };

                window.addEventListener('pointerup', onUp);
                window.addEventListener('pointercancel', onUp);
            });
        }
        attachSmartTap(document.getElementById('btn-quick-tax-save'), saveQuickTaxModal);
        attachSmartTap(document.getElementById('btn-quick-tax-cancel'), closeQuickTaxModal);

        /* 📸 鍵盤佈局快照 (Snapshots) 切換與儲存 */
        const KEY_KEYBOARD_SNAPSHOTS = 'bCalc_keyboard_snapshots';
        const PRESET_SNAPSHOT_CONFIGS = {
            'biz': {
                grid: '4x5',
                layout: ['clear', 'backspace', 'percent', 'divide', 'num_7', 'num_8', 'num_9', 'multiply', 'num_4', 'num_5', 'num_6', 'subtract', 'num_1', 'num_2', 'num_3', 'add', 'tax_plus', 'num_0', 'dot', 'equal']
            },
            'travel': {
                grid: '4x5',
                layout: ['clear', 'backspace', 'percent', 'divide', 'num_7', 'num_8', 'num_9', 'multiply', 'num_4', 'num_5', 'num_6', 'subtract', 'num_1', 'num_2', 'num_3', 'add', 'paren', 'num_0', 'dot', 'equal']
            },
            'math': {
                grid: '5x8',
                layout: [...PRESET_DEFAULT_LAYOUTS['5x8']]
            }
        };

        function updateSnapshotUI(orientation = activeEditOrientation) {
            try {
                const snapshots = JSON.parse(localStorage.getItem(KEY_KEYBOARD_SNAPSHOTS)) || {};
                const activeKey = snapshots[orientation]?.activeSnapshot || 'biz';
                document.querySelectorAll('.snapshot-chip[data-snapshot]').forEach(c => {
                    if (c.dataset.snapshot === activeKey) {
                        c.classList.add('active');
                    } else {
                        c.classList.remove('active');
                    }
                });
            } catch (e) {}
        }

        /* 📱 模式切換：直向鍵盤 / 橫向鍵盤 */
        document.querySelectorAll('.orientation-mode-selector .mode-btn').forEach(btn => {
            attachSmartTap(btn, () => {
                triggerVibration();
                activeEditOrientation = btn.dataset.orientation;
                updateOrientationModeBtnsUI();
                syncKeyboardState(activeEditOrientation);
                updateSnapshotUI(activeEditOrientation);
                updateGridCols();
                renderCustomKeyboard();
                renderMainKeyboard();
            });
        });

        document.querySelectorAll('.snapshot-chip[data-snapshot]').forEach(btn => {
            attachSmartTap(btn, () => {
                triggerVibration();
                const snapKey = btn.dataset.snapshot;

                // 1. 保存當前方案至對應快照 Slot
                autoSaveSnapshot(activeEditOrientation);

                // 2. 讀取點選目標之快照數據 (若無自訂檔則帶入官方預設)
                const snapshots = JSON.parse(localStorage.getItem(KEY_KEYBOARD_SNAPSHOTS)) || {};
                if (!snapshots[activeEditOrientation]) snapshots[activeEditOrientation] = {};
                
                let targetConfig = snapshots[activeEditOrientation][snapKey];
                if (!targetConfig || !targetConfig.grid || !Array.isArray(targetConfig.layout)) {
                    targetConfig = PRESET_SNAPSHOT_CONFIGS[snapKey] || PRESET_SNAPSHOT_CONFIGS['biz'];
                }

                // 3. 切換 activeSnapshot
                snapshots[activeEditOrientation].activeSnapshot = snapKey;
                snapshots[activeEditOrientation][snapKey] = {
                    grid: targetConfig.grid,
                    layout: [...targetConfig.layout]
                };
                localStorage.setItem(KEY_KEYBOARD_SNAPSHOTS, JSON.stringify(snapshots));

                // 4. 更新當前狀態與單寫入存檔
                currentKeyboardGrid = targetConfig.grid;
                currentKeyboardLayout = [...targetConfig.layout];

                const gridKey = (activeEditOrientation === 'landscape') ? KEY_KEYBOARD_GRID_LANDSCAPE : KEY_KEYBOARD_GRID;
                const layoutKey = (activeEditOrientation === 'landscape') ? KEY_KEYBOARD_LAYOUT_LANDSCAPE : KEY_KEYBOARD_LAYOUT;
                localStorage.setItem(gridKey, currentKeyboardGrid);
                localStorage.setItem(layoutKey, JSON.stringify(currentKeyboardLayout));

                // 5. 刷新 UI 與 Undo 歷史紀錄
                updateSnapshotUI(activeEditOrientation);
                updateGridCols();
                renderCustomKeyboard();
                renderMainKeyboard();
                pushUndoState();

                const name = btn.textContent.trim();
                showToastMsg((I18N[currentLang].toastSnapshotLoaded || "LOADED: {name}").replace('{name}', name));
            });
        });

        const btnSnapshotSave = document.getElementById('btn-snapshot-save');
        if (btnSnapshotSave) {
            attachSmartTap(btnSnapshotSave, () => {
                triggerVibration(true);
                const snapshots = JSON.parse(localStorage.getItem(KEY_KEYBOARD_SNAPSHOTS) || '{}');
                snapshots.custom = {
                    grid: currentKeyboardGrid,
                    layout: [...currentKeyboardLayout]
                };
                localStorage.setItem(KEY_KEYBOARD_SNAPSHOTS, JSON.stringify(snapshots));
                showToastMsg(I18N[currentLang].toastSnapshotSaved || "SNAPSHOT SAVED!");
            });
        }

        attachSmartTap(document.getElementById('btn-settings'), (e) => toggleMenu('settings', e));
        attachSmartTap(document.getElementById('btn-history'), (e) => toggleMenu('history', e));
        attachSmartTap(document.getElementById('btn-ai-scan'), (e) => toggleMenu('ai-scan', e));
        attachSmartTap(document.getElementById('btn-open-keyboard'), guardSubMenuOpen(openKeyboardCustomizer));
        attachSmartTap(document.getElementById('btn-keyboard-back'), () => {
            // 檢查是否缺少 刪除鍵(backspace)、清除鍵(clear)、等於鍵(equal) 任一個
            const missing = [];
            if (!currentKeyboardLayout.includes('backspace')) missing.push(I18N[currentLang].keyNameBackspace);
            if (!currentKeyboardLayout.includes('clear')) missing.push(I18N[currentLang].keyNameClear);
            if (!currentKeyboardLayout.includes('equal')) missing.push(I18N[currentLang].keyNameEqual);

            if (missing.length > 0) {
                triggerVibration(true);
                const separator = currentLang === 'zh' ? '、' : ', ';
                const msg = I18N[currentLang].toastMissingKeys.replace('{keys}', missing.join(separator));
                showToastMsg(msg);
            } else {
                triggerVibration(false);
            }

            // 點擊「完成」時，才自動縮減末尾全為空白的列
            const config = GRID_CONFIGS[currentKeyboardGrid] || GRID_CONFIGS['4x5'];
            const cols = config.cols;
            while (currentKeyboardLayout.length > cols) {
                const lastRow = currentKeyboardLayout.slice(-cols);
                if (lastRow.every(k => k === 'blank')) {
                    currentKeyboardLayout.splice(-cols);
                } else {
                    break;
                }
            }

            // 自動同步對應規格按鈕（例如 24鍵自動縮為20鍵 -> 4x5）
            Object.keys(GRID_CONFIGS).forEach(gk => {
                if (GRID_CONFIGS[gk].cols === cols && GRID_CONFIGS[gk].total === currentKeyboardLayout.length) {
                    currentKeyboardGrid = gk;
                    saveKeyboardGrid(currentKeyboardGrid, activeEditOrientation);
                }
            });

            saveKeyboardLayout(currentKeyboardLayout, activeEditOrientation);
            syncKeyboardState();
            updateGridCols();
            renderCustomKeyboard();
            renderMainKeyboard();
            navigateSubMenu('keyboard-settings-menu', 'settings-menu', 'backward');
        });
        attachSmartTap(document.getElementById('btn-keyboard-reset'), () => {
            triggerVibration();
            let activeSnap = 'biz';
            try {
                const snapshots = JSON.parse(localStorage.getItem(KEY_KEYBOARD_SNAPSHOTS)) || {};
                activeSnap = snapshots[activeEditOrientation]?.activeSnapshot || 'biz';
            } catch (e) {}
            const snapPreset = PRESET_SNAPSHOT_CONFIGS[activeSnap];
            if (snapPreset && activeSnap !== 'biz') {
                currentKeyboardGrid = snapPreset.grid;
                currentKeyboardLayout = [...snapPreset.layout];
            } else {
                currentKeyboardGrid = (activeEditOrientation === 'landscape') ? '6x4' : '4x5';
                currentKeyboardLayout = [...(PRESET_DEFAULT_LAYOUTS[currentKeyboardGrid] || DEFAULT_KEYBOARD_LAYOUT)];
            }
            saveKeyboardGrid(currentKeyboardGrid, activeEditOrientation);
            saveKeyboardLayout(currentKeyboardLayout, activeEditOrientation);
            pushUndoState();
            updateGridCols();
            renderCustomKeyboard();
            renderMainKeyboard();
            showToastMsg(I18N[currentLang].toastKeyboardReset);
        });

        document.querySelectorAll('.grid-preset-btn').forEach(btn => {
            attachSmartTap(btn, () => setGridPreset(btn.dataset.grid));
        });

        document.querySelectorAll('.pool-tab-btn').forEach(btn => {
            attachSmartTap(btn, () => {
                triggerVibration();
                document.querySelectorAll('.pool-tab-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                updateGliders();
                renderKeyPool(btn.dataset.category, true);
            });
        });

        attachSmartTap(document.getElementById('btn-open-style'), guardSubMenuOpen(() => {
            navigateSubMenu('settings-menu', 'style-settings-menu', 'forward');
            requestAnimationFrame(() => updateGliders());
            setTimeout(updateGliders, 60);
        }));
        attachSmartTap(document.getElementById('btn-style-back'), () => {
            navigateSubMenu('style-settings-menu', 'settings-menu', 'backward');
            requestAnimationFrame(() => updateGliders());
            setTimeout(updateGliders, 60);
        });

        attachSmartTap(document.getElementById('btn-open-excel-settings'), guardSubMenuOpen(() => {
            syncExcelSettingsUI();
            navigateSubMenu('settings-menu', 'excel-settings-menu', 'forward');
            requestAnimationFrame(() => updateGliders());
            setTimeout(updateGliders, 60);
        }));
        attachSmartTap(document.getElementById('btn-excel-settings-back'), () => {
            navigateSubMenu('excel-settings-menu', 'settings-menu', 'backward');
            requestAnimationFrame(() => updateGliders());
            setTimeout(updateGliders, 60);
        });

        // Excel 匯出設定按鈕群組事件
        document.querySelectorAll('.excel-range-btn').forEach(btn => {
            attachSmartTap(btn, () => {
                triggerVibration();
                excelExportConfig.dateRange = btn.dataset.range || 'all';
                localStorage.setItem(KEY_EXCEL_SETTINGS, JSON.stringify(excelExportConfig));
                document.querySelectorAll('.excel-range-btn').forEach(b => {
                    b.classList.toggle('active', b.dataset.range === excelExportConfig.dateRange);
                });
                updateGliders();
            });
        });

        document.querySelectorAll('.excel-chip').forEach(chip => {
            attachSmartTap(chip, () => {
                triggerVibration();
                const cat = chip.dataset.cat;
                if (!excelExportConfig.categories) excelExportConfig.categories = ['food', 'shopping', 'transport', 'other'];
                const idx = excelExportConfig.categories.indexOf(cat);
                if (idx > -1) {
                    if (excelExportConfig.categories.length > 1) {
                        excelExportConfig.categories.splice(idx, 1);
                    } else {
                        showToastMsg(I18N[currentLang].errCategoryRequired || "至少保留一個分類");
                        return;
                    }
                } else {
                    excelExportConfig.categories.push(cat);
                }
                localStorage.setItem(KEY_EXCEL_SETTINGS, JSON.stringify(excelExportConfig));
                chip.classList.toggle('active', excelExportConfig.categories.includes(cat));
            });
        });

        const optTaxEl = document.getElementById('excel-opt-tax');
        if (optTaxEl) {
            optTaxEl.addEventListener('change', (e) => {
                triggerVibration();
                excelExportConfig.includeTax = e.target.checked;
                localStorage.setItem(KEY_EXCEL_SETTINGS, JSON.stringify(excelExportConfig));
            });
        }

        const optForeignEl = document.getElementById('excel-opt-foreign');
        if (optForeignEl) {
            optForeignEl.addEventListener('change', (e) => {
                triggerVibration();
                excelExportConfig.includeForeign = e.target.checked;
                localStorage.setItem(KEY_EXCEL_SETTINGS, JSON.stringify(excelExportConfig));
            });
        }

        const optConvertedEl = document.getElementById('excel-opt-converted');
        if (optConvertedEl) {
            optConvertedEl.addEventListener('change', (e) => {
                triggerVibration();
                excelExportConfig.includeConverted = e.target.checked;
                localStorage.setItem(KEY_EXCEL_SETTINGS, JSON.stringify(excelExportConfig));
            });
        }

        const optSummaryEl = document.getElementById('excel-opt-summary-block');
        if (optSummaryEl) {
            optSummaryEl.addEventListener('change', (e) => {
                triggerVibration();
                excelExportConfig.summaryBlock = e.target.checked;
                localStorage.setItem(KEY_EXCEL_SETTINGS, JSON.stringify(excelExportConfig));
            });
        }

        const optFlattenEl = document.getElementById('excel-opt-flatten');
        if (optFlattenEl) {
            optFlattenEl.addEventListener('change', (e) => {
                triggerVibration();
                excelExportConfig.flattenSubItems = e.target.checked;
                localStorage.setItem(KEY_EXCEL_SETTINGS, JSON.stringify(excelExportConfig));
            });
        }

        const optSplitByDateEl = document.getElementById('excel-opt-split-by-date');
        if (optSplitByDateEl) {
            optSplitByDateEl.addEventListener('change', (e) => {
                triggerVibration();
                excelExportConfig.splitByDate = e.target.checked;
                localStorage.setItem(KEY_EXCEL_SETTINGS, JSON.stringify(excelExportConfig));
            });
        }

        const prefixInputEl = document.getElementById('excel-file-prefix');
        if (prefixInputEl) {
            prefixInputEl.addEventListener('input', (e) => {
                excelExportConfig.filePrefix = e.target.value;
                localStorage.setItem(KEY_EXCEL_SETTINGS, JSON.stringify(excelExportConfig));
            });
        }

        const sheetNameInputEl = document.getElementById('excel-sheet-name');
        if (sheetNameInputEl) {
            sheetNameInputEl.addEventListener('input', (e) => {
                excelExportConfig.sheetName = e.target.value;
                localStorage.setItem(KEY_EXCEL_SETTINGS, JSON.stringify(excelExportConfig));
            });
        }

        // 儲存位置按鈕綁定
        document.querySelectorAll('.excel-location-btn').forEach(btn => {
            attachSmartTap(btn, async () => {
                triggerVibration();
                const newLoc = btn.dataset.location || 'downloads';
                excelExportConfig.saveLocation = newLoc;
                localStorage.setItem(KEY_EXCEL_SETTINGS, JSON.stringify(excelExportConfig));
                syncExcelSettingsUI();
                updateGliders();

                // 若切換到「指定資料夾」且尚未選擇過資料夾，直接貼心喚起資料夾挑選對話框
                if (newLoc === 'custom' && !excelExportConfig.customDirName) {
                    await pickExcelCustomFolder();
                }
            });
        });

        // 點擊「選擇資料夾」或資料夾名稱卡片均可重新挑選目錄
        const btnPickFolder = document.getElementById('btn-excel-pick-folder');
        if (btnPickFolder) {
            attachSmartTap(btnPickFolder, () => {
                triggerVibration();
                pickExcelCustomFolder();
            });
        }
        const customFolderBox = document.getElementById('excel-custom-folder-row');
        if (customFolderBox) {
            attachSmartTap(customFolderBox, (e) => {
                if (e.target.id === 'btn-excel-pick-folder') return;
                triggerVibration();
                pickExcelCustomFolder();
            });
        }

        attachSmartTap(document.getElementById('btn-excel-settings-reset'), async () => {
            triggerVibration();
            localStorage.removeItem(KEY_EXCEL_SETTINGS);
            await deleteFromIDB(IDB_KEY_EXCEL_DIR_HANDLE);
            excelExportConfig = { ...DEFAULT_EXCEL_CONFIG };
            syncExcelSettingsUI();
            updateGliders();
            showToastMsg(I18N[currentLang].excelSettingsReset || "Excel 設定已恢復預設值");
        });

        attachSmartTap(document.getElementById('btn-open-tax'), guardSubMenuOpen(() => navigateSubMenu('settings-menu', 'tax-settings-menu', 'forward')));
        attachSmartTap(document.getElementById('btn-tax-back'), () => navigateSubMenu('tax-settings-menu', 'settings-menu', 'backward'));

        attachSmartTap(document.getElementById('btn-open-rates'), guardSubMenuOpen(() => {
            syncRateInputsUI();
            navigateSubMenu('settings-menu', 'rate-settings-menu', 'forward');
        }));
        attachSmartTap(document.getElementById('btn-rate-back'), () => navigateSubMenu('rate-settings-menu', 'settings-menu', 'backward'));
        
        attachSmartTap(document.getElementById('btn-open-ai-scan-settings'), guardSubMenuOpen(() => {
            if (window.updateGeminiKeyUI) window.updateGeminiKeyUI();
            navigateSubMenu('settings-menu', 'ai-scan-settings-menu', 'forward');
        }));
        
        attachSmartTap(document.getElementById('btn-rate-reset'), () => {
            triggerVibration();
            baseRateCurrency = "USD";
            localStorage.removeItem(KEY_RATES);
            localStorage.removeItem(KEY_RATES_TIME);
            fetchRates(true);
        });

        attachSmartTap(document.getElementById('btn-settings-reset'), () => {
            triggerVibration();
            document.getElementById('confirm-reset-modal').classList.add('show');
        });

        /* 🔥 大數字顯示模式按鈕綁定 */
        document.querySelectorAll('.number-format-btn').forEach(btn => {
            attachSmartTap(btn, () => setLargeNumberFormat(btn.dataset.format));
        });

        document.getElementById('haptic-toggle').addEventListener('change', (e) => {
            triggerVibration();
            localStorage.setItem(KEY_HAPTIC, e.target.checked ? 'true' : 'false');
        });

        const bubbleToggle = document.getElementById('category-bubble-toggle');
        if (bubbleToggle) {
            bubbleToggle.addEventListener('change', (e) => {
                triggerVibration();
                isCategoryBubbleEnabled = e.target.checked;
                localStorage.setItem(KEY_CATEGORY_BUBBLE, isCategoryBubbleEnabled ? 'true' : 'false');
                if (!isCategoryBubbleEnabled) hideCategoryBubble();
                updateCategorySummaryVisibility();
            });
        }

        const aiScanToggle = document.getElementById('ai-scan-toggle');
        if (aiScanToggle) {
            aiScanToggle.addEventListener('change', (e) => {
                triggerVibration();
                const isEnabled = !!e.target.checked;
                localStorage.setItem(KEY_AI_SCAN_ENABLED, isEnabled ? 'true' : 'false');
                applyAiScanVisibility(isEnabled);
            });
        }

        document.querySelectorAll('.lang-btn').forEach(btn => {
            attachSmartTap(btn, () => setLanguage(btn.dataset.lang));
        });

        document.querySelectorAll('.font-btn').forEach(btn => {
            attachSmartTap(btn, () => setFontStyle(btn.dataset.font));
        });

        document.querySelectorAll('.theme-mode-btn').forEach(btn => {
            attachSmartTap(btn, () => setThemeMode(btn.dataset.theme));
        });

        document.querySelectorAll('.currency-btn-group').forEach(btn => {
            attachSmartTap(btn, () => {
                const code = btn.dataset.code;
                setBaseCurrency(code);
            });
        });

        document.querySelectorAll('input[type="number"], input[type="text"]').forEach(input => {
            attachSmartTap(input, () => {
                if (input.disabled) return;
                input.removeAttribute('readonly');
                input.focus();
            });
            input.addEventListener('blur', () => {
                input.setAttribute('readonly', 'true');
            });
        });

        // ─── 綁定下拉選單動態遮罩漸層提示 (有東西可捲才淡出) ───
        function bindDropdownFade(el) {
            if (!el || el._hasFadeBound) return;
            el._hasFadeBound = true;
            const update = () => {
                const canUp   = el.scrollTop > 2;
                const canDown = el.scrollTop + el.clientHeight < el.scrollHeight - 2;
                el.classList.toggle('fade-top', canUp);
                el.classList.toggle('fade-bottom', canDown);
            };
            el.addEventListener('scroll', update, { passive: true });
            // 選單打開 (class 變成 show) 或內容改變時重新計算
            if (window.MutationObserver) {
                new MutationObserver(() => requestAnimationFrame(update))
                    .observe(el, { attributes: true, attributeFilter: ['class'] });
            }
            if (window.ResizeObserver) {
                new ResizeObserver(update).observe(el);
            }
            requestAnimationFrame(update);
        }

        document.querySelectorAll('.dropdown-options').forEach(el => {
            bindDropdownFade(el);
            attachSmartTap(el, (e, option) => {
                const type = el.id.split('-')[1];
                selectCurrency(type, option.dataset.code, option.dataset.flag);
            }, { selector: '.dropdown-option' });
        });

        attachSmartTap(window, (e) => {
            if (!e.target.closest('.custom-dropdown')) {
                document.getElementById('options-from')?.classList.remove('show');
                document.getElementById('options-to')?.classList.remove('show');
                if (typeof updateDropdownBackdrop === 'function') updateDropdownBackdrop();
            }
        });

        const dropdownBackdrop = document.getElementById('dropdown-backdrop');
        if (dropdownBackdrop) {
            attachSmartTap(dropdownBackdrop, () => {
                document.getElementById('options-from')?.classList.remove('show');
                document.getElementById('options-to')?.classList.remove('show');
                if (typeof updateDropdownBackdrop === 'function') updateDropdownBackdrop();
            });
        }

        attachSmartTap(document.getElementById('theme-palette'), (e, swatch) => {
            if (swatch.classList.contains('custom-btn')) toggleCustomColorMenu();
            else {
                document.getElementById('custom-color-menu').classList.remove('show');
                applyThemeColor(swatch.dataset.color);
                renderThemePalette();
            }
        }, { selector: '.color-swatch' });
        
        const colorField = document.getElementById('color-field');
        const hueSlider = document.getElementById('hue-slider-container');
        
        if (colorField && hueSlider) {
            let colorFieldRaf = null;
            let hueSliderRaf = null;

            colorField.addEventListener('pointerdown', (e) => {
                triggerVibration();
                colorField.setPointerCapture(e.pointerId);
                let cachedRect = colorField.getBoundingClientRect();

                const moveHandler = (ev) => {
                    if (colorFieldRaf) return;
                    colorFieldRaf = requestAnimationFrame(() => {
                        colorFieldRaf = null;
                        if (cachedRect.width === 0 || cachedRect.height === 0) return;
                        const x = Math.max(0, Math.min(ev.clientX - cachedRect.left, cachedRect.width));
                        const y = Math.max(0, Math.min(ev.clientY - cachedRect.top, cachedRect.height));
                        curS = x / cachedRect.width;
                        curV = 1 - (y / cachedRect.height);
                        updateCustomPicker();
                    });
                };
                const upHandler = (ev) => {
                    if (colorFieldRaf) { cancelAnimationFrame(colorFieldRaf); colorFieldRaf = null; }
                    colorField.releasePointerCapture(ev.pointerId);
                    colorField.removeEventListener('pointermove', moveHandler);
                    colorField.removeEventListener('pointerup', upHandler);
                    colorField.removeEventListener('pointercancel', upHandler);
                };
                colorField.addEventListener('pointermove', moveHandler, { passive: true });
                colorField.addEventListener('pointerup', upHandler);
                colorField.addEventListener('pointercancel', upHandler);
                moveHandler(e);
            });

            hueSlider.addEventListener('pointerdown', (e) => {
                triggerVibration();
                hueSlider.setPointerCapture(e.pointerId);
                let cachedRect = hueSlider.getBoundingClientRect();

                const moveHandler = (ev) => {
                    if (hueSliderRaf) return;
                    hueSliderRaf = requestAnimationFrame(() => {
                        hueSliderRaf = null;
                        if (cachedRect.height === 0) return;
                        const y = Math.max(0, Math.min(ev.clientY - cachedRect.top, cachedRect.height));
                        curH = (y / cachedRect.height) * 360;
                        updateCustomPicker();
                    });
                };
                const upHandler = (ev) => {
                    if (hueSliderRaf) { cancelAnimationFrame(hueSliderRaf); hueSliderRaf = null; }
                    hueSlider.releasePointerCapture(ev.pointerId);
                    hueSlider.removeEventListener('pointermove', moveHandler);
                    hueSlider.removeEventListener('pointerup', upHandler);
                    hueSlider.removeEventListener('pointercancel', upHandler);
                };
                hueSlider.addEventListener('pointermove', moveHandler, { passive: true });
                hueSlider.addEventListener('pointerup', upHandler);
                hueSlider.addEventListener('pointercancel', upHandler);
                moveHandler(e);
            });
        }
        document.getElementById('hex-input').addEventListener('change', updateFromHex);
        attachSmartTap(document.getElementById('btn-dec-minus'), () => changeDecimals(-1));
        attachSmartTap(document.getElementById('btn-dec-plus'), () => changeDecimals(1));
        
        document.querySelectorAll('.percent-mode-btn').forEach(btn => {
            attachSmartTap(btn, () => setPercentageMode(btn.dataset.percent));
        });

        const btnShareLine = document.getElementById('btn-history-share');
        if (btnShareLine) attachSmartTap(btnShareLine, shareHistoryText);

        const btnExportExcel = document.getElementById('btn-history-export-excel');
        if (btnExportExcel) attachSmartTap(btnExportExcel, exportHistoryExcel);



        // 綁定即時分類氣泡按鈕
        document.querySelectorAll('#category-bubble .cat-chip').forEach(chip => {
            attachSmartTap(chip, (e) => {
                e.stopPropagation();
                setLatestHistoryCategory(chip.dataset.cat);
            });
        });

        // 綁定歷史 Modal 內的分類切換按鈕
        document.querySelectorAll('#modal-category-picker .modal-cat-chip').forEach(chip => {
            attachSmartTap(chip, (e) => {
                e.stopPropagation();
                changeHistoryItemCategory(chip.dataset.cat);
            });
        });

        const memBadge = document.getElementById('mem-indicator');
        if (memBadge) {
            attachSmartTap(memBadge, () => {
                instantInput(null, 'memoryRecall');
            });
        }

        const resWrapper = document.getElementById('result-wrapper');
        if (resWrapper) {
            attachSmartTap(resWrapper, (e) => {
                if (isEvaluated) return;
                triggerVibration(false);
                const resScreen = document.getElementById('result-screen');
                if (!resScreen) return;

                // 利用瀏覽器原生 Caret API 取得點擊位置的 DOM 文字節點與字元偏移
                let domNode = null, domOffset = 0;
                if (document.caretPositionFromPoint) {
                    const cp = document.caretPositionFromPoint(e.clientX, e.clientY);
                    if (cp) { domNode = cp.offsetNode; domOffset = cp.offset; }
                } else if (document.caretRangeFromPoint) {
                    const range = document.caretRangeFromPoint(e.clientX, e.clientY);
                    if (range) { domNode = range.startContainer; domOffset = range.startOffset; }
                }

                if (!domNode || !resScreen.contains(domNode)) {
                    cursorPos = currentInput.length;
                    updateDisplay();
                    return;
                }

                let rawPos = 0;
                let found = false;

                function walkNodes(node) {
                    if (found) return;
                    if (node.nodeType === Node.TEXT_NODE) {
                        const len = node.textContent.length;
                        if (node === domNode) {
                            rawPos += domOffset;
                            found = true;
                        } else {
                            rawPos += len;
                        }
                    } else if (node.tagName === 'SUP') {
                        const supText = node.textContent;
                        if (node.contains(domNode)) {
                            rawPos += 1;
                            for (const child of node.childNodes) {
                                if (found) break;
                                if (child.nodeType === Node.TEXT_NODE) {
                                    if (child === domNode) {
                                        rawPos += domOffset;
                                        found = true;
                                    } else {
                                        rawPos += child.textContent.length;
                                    }
                                }
                            }
                            if (!found) { rawPos += supText.length; found = true; }
                        } else {
                            rawPos += 1 + supText.length;
                        }
                    } else {
                        for (const child of node.childNodes) walkNodes(child);
                    }
                }

                for (const child of resScreen.childNodes) {
                    if (found) break;
                    if (child.classList && child.classList.contains('formula-cursor')) continue;
                    if (child.classList && (child.classList.contains('existing-digits') || child.classList.contains('new-digit'))) {
                        for (const inner of child.childNodes) { if (!found) walkNodes(inner); }
                    } else {
                        walkNodes(child);
                    }
                }

                cursorPos = Math.max(0, Math.min(rawPos, currentInput.length));
                updateDisplay();
            });
        }

        ['TWD', 'JPY', 'USD', 'KRW', 'EUR', 'CNY', 'MYR', 'SGD', 'AUD', 'VND', 'THB'].forEach(code => {
            const input = document.getElementById(`tax-input-${code}`);
            if (input) input.addEventListener('change', (e) => updateTaxRate(code, e.target.value));

            const rateInput = document.getElementById(`rate-input-${code}`);
            if (rateInput) rateInput.addEventListener('change', (e) => updateCustomRate(code, e.target.value));
        });

        attachSmartTap(document.getElementById('refresh-rate-btn'), () => fetchRates(true));
        attachSmartTap(document.getElementById('btn-settings-done'), (e) => toggleMenu('settings', e));

        // 歷史紀錄雙模式分頁切換 (記帳紀錄 vs 商務紀錄)
        const tabAccounting = document.getElementById('tab-history-accounting');
        const tabBusiness = document.getElementById('tab-history-business');
        if (tabAccounting && tabBusiness) {
            attachSmartTap(tabAccounting, () => {
                triggerVibration(false);
                currentHistoryMode = 'accounting';
                tabAccounting.classList.add('active');
                tabBusiness.classList.remove('active');
                renderHistory();
            });
            attachSmartTap(tabBusiness, () => {
                triggerVibration(false);
                currentHistoryMode = 'business';
                tabBusiness.classList.add('active');
                tabAccounting.classList.remove('active');
                renderHistory();
            });
        }

        attachSmartTap(document.getElementById('history-container'), (e, item) => {
            openHistoryModal(parseInt(item.dataset.index), e);
        }, { selector: '.history-item' });
        
        attachSmartTap(document.getElementById('btn-history-clear'), () => {
            triggerVibration();
            const descEl = document.querySelector('#confirm-modal-card .alert-desc');
            if (descEl) {
                const descKey = currentHistoryMode === 'accounting' ? 'clearAccountingHistoryDesc' : 'clearBusinessHistoryDesc';
                descEl.textContent = (I18N[currentLang] && I18N[currentLang][descKey]) || I18N[currentLang].clearHistoryDesc;
            }
            document.getElementById('confirm-clear-modal').classList.add('show');
        });
        attachSmartTap(document.getElementById('btn-history-done'), (e) => toggleMenu('history', e));
        attachSmartTap(document.getElementById('btn-ai-scan-close'), (e) => toggleMenu('ai-scan', e));
        attachSmartTap(document.getElementById('btn-ai-scan-settings-back'), () => navigateSubMenu('ai-scan-settings-menu', 'settings-menu', 'backward'));

        attachSmartTap(document.getElementById('history-modal'), closeHistoryModal);
        document.getElementById('history-modal-card').addEventListener('pointerdown', (e) => e.stopPropagation());
        document.querySelectorAll('#history-modal-card .modal-btn').forEach(btn => {
            attachSmartTap(btn, () => {
                const action = btn.dataset.action;
                if (action === 'cancel') closeHistoryModal();
                else applyHistoryOption(action);
            });
        });

        attachSmartTap(document.getElementById('confirm-clear-modal'), () => {
            document.getElementById('confirm-clear-modal').classList.remove('show');
        });
        document.getElementById('confirm-modal-card').addEventListener('pointerdown', (e) => e.stopPropagation());
        document.querySelectorAll('#confirm-modal-card .alert-btn').forEach(btn => {
            attachSmartTap(btn, () => {
                const action = btn.dataset.action;
                if (action === 'confirm-clear') {
                    triggerVibration();
                    calcHistory = calcHistory.filter(item => {
                        const isBiz = (item.category || 'business') === 'business';
                        return currentHistoryMode === 'accounting' ? isBiz : !isBiz;
                    });
                    if (calcHistory.length === 0) {
                        localStorage.setItem(KEY_HISTORY, JSON.stringify([]));
                        deleteFromIDB(KEY_HISTORY);
                    } else {
                        saveHistoryStorage();
                    }
                    renderHistory();
                    document.getElementById('confirm-clear-modal').classList.remove('show');
                    showToastMsg(I18N[currentLang].toastHistoryCleared);
                } else if (action === 'cancel-clear') {
                    triggerVibration();
                    document.getElementById('confirm-clear-modal').classList.remove('show');
                }
            });
        });

        attachSmartTap(document.getElementById('confirm-reset-modal'), () => {
            document.getElementById('confirm-reset-modal').classList.remove('show');
        });
        document.getElementById('confirm-reset-card').addEventListener('pointerdown', (e) => e.stopPropagation());
        document.querySelectorAll('#confirm-reset-card .alert-btn').forEach(btn => {
            attachSmartTap(btn, () => {
                const action = btn.dataset.action;
                if (action === 'confirm-reset') {
                    resetAllSettings();
                    document.getElementById('confirm-reset-modal').classList.remove('show');
                } else if (action === 'cancel-reset') {
                    triggerVibration();
                    document.getElementById('confirm-reset-modal').classList.remove('show');
                }
            });
        });

        attachSmartTap(window, (e) => {
            resetInactivityTimer();
            const headerArea = document.getElementById('header-area');
            const capsule = document.getElementById('top-capsule');
            if (headerArea && !headerArea.classList.contains('collapsed')) {
                if (capsule && !capsule.contains(e.target) && !e.target.closest('.action-bar') && !e.target.closest('.overlay-menu')) {
                    setCapsuleCollapsed(true);
                }
            }
        });
        window.addEventListener('mousemove', resetInactivityTimer);
        window.addEventListener('keydown', resetInactivityTimer);
        window.addEventListener('touchstart', resetInactivityTimer);

        attachSmartTap(document.getElementById('top-capsule'), (e) => {
            const headerArea = document.getElementById('header-area');
            if (headerArea) {
                if (headerArea.classList.contains('collapsed')) {
                    if (e.target.closest('#tax-btn')) return;
                    e.stopPropagation();
                    e.preventDefault();
                    setCapsuleCollapsed(false);
                    resetInactivityTimer();
                } else {
                    const isInteractive = e.target.closest('.dropdown-trigger') || 
                                          e.target.closest('.dropdown-options') || 
                                          e.target.closest('#btn-swap') || 
                                          e.target.closest('#tax-btn') || 
                                          e.target.closest('#same-currency-label');
                    if (!isInteractive) {
                        e.stopPropagation();
                        e.preventDefault();
                        setCapsuleCollapsed(true);
                    }
                }
            }
        });
    }

    let waitingServiceWorker = null;

    window.addEventListener('DOMContentLoaded', () => {
        if (typeof DOM !== 'undefined' && DOM.init) DOM.init();
        if (DOM.phoneContainer) {
            DOM.phoneContainer.addEventListener('scroll', () => {
                if (DOM.phoneContainer.scrollTop !== 0) DOM.phoneContainer.scrollTop = 0;
                if (DOM.phoneContainer.scrollLeft !== 0) DOM.phoneContainer.scrollLeft = 0;
            });
        }
        window.addEventListener('online', () => { updateRateFreshnessUI(); fetchRates(); });
        window.addEventListener('offline', () => { updateRateFreshnessUI(); });
        renderCurrencyUI();
        applyAiScanVisibility(localStorage.getItem(KEY_AI_SCAN_ENABLED) !== 'false');

        const isSupportedProtocol = location.protocol === 'https:' || location.protocol === 'http:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
        if ('serviceWorker' in navigator && isSupportedProtocol) {
            navigator.serviceWorker.register('./sw.js', { scope: './' }).then((reg) => {
                reg.addEventListener('updatefound', () => {
                    const newWorker = reg.installing;
                    if (!newWorker) return;
                    newWorker.addEventListener('statechange', () => {
                        if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                            waitingServiceWorker = newWorker;
                            const banner = document.getElementById('pwa-update-banner');
                            if (banner) banner.classList.add('show');
                        }
                    });
                });

                if (reg.waiting && navigator.serviceWorker.controller) {
                    waitingServiceWorker = reg.waiting;
                    const banner = document.getElementById('pwa-update-banner');
                    if (banner) banner.classList.add('show');
                }
            }).catch((err) => console.warn('[Service Worker] Registration failed:', err));

            navigator.serviceWorker.addEventListener('controllerchange', () => {
                window.location.reload();
            });

            const updateBtn = document.getElementById('pwa-update-btn');
            if (updateBtn) {
                const handleUpdate = () => {
                    const banner = document.getElementById('pwa-update-banner'); if (banner) banner.classList.remove('show');
                    triggerVibration(false);
                    if (waitingServiceWorker) {
                        try {
                            waitingServiceWorker.postMessage({ type: 'SKIP_WAITING' });
                        } catch (e) {
                            console.warn('[PWA] postMessage failed:', e);
                        }
                        // 防呆 fallback：若 controllerchange 未能及時觸發，500ms 後強制重整
                        setTimeout(() => {
                            window.location.reload();
                        }, 500);
                    } else {
                        window.location.reload();
                    }
                };

                attachSmartTap(updateBtn, handleUpdate);
                updateBtn.addEventListener('click', handleUpdate);
            }
        }

        const isLightStored = localStorage.getItem(KEY_LIGHT_MODE) === 'true';
        applyLightMode(isLightStored);

        if (localStorage.getItem(KEY_HAPTIC) !== null) {
            document.getElementById('haptic-toggle').checked = (localStorage.getItem(KEY_HAPTIC) === 'true');
        }

        if (localStorage.getItem(KEY_CATEGORY_BUBBLE) !== null) {
            const catToggle = document.getElementById('category-bubble-toggle');
            if (catToggle) catToggle.checked = (localStorage.getItem(KEY_CATEGORY_BUBBLE) !== 'false');
        }

        document.getElementById('decimal-display').textContent = decimals;

        // 初始化大數字顯示模式按鈕狀態
        document.querySelectorAll('.number-format-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.format === largeNumberFormat);
        });

        const isFirstTimeUser = (localStorage.getItem(KEY_CURRENCY_FROM) === null);

        setLanguage(currentLang);
        setFontStyle(fontStyle);

        Object.keys(customTaxRates).forEach(k => {
            const el = document.getElementById(`tax-input-${k}`);
            if (el) el.value = customTaxRates[k];
        });

        if (window.ModeManager && typeof window.ModeManager.getMode === 'function') {
            switchSnapshotForMode(window.ModeManager.getMode());
        }
        initEvents();
        syncExcelSettingsUI();
        updateMemoryIndicator();
        updateTrigModeIndicator();
        const trigModeEl = document.getElementById('trig-mode-indicator');
        if (trigModeEl) {
            trigModeEl.addEventListener('click', () => {
                triggerVibration(false);
                toggleTrigMode();
            });
        }
        document.querySelectorAll('.graph-angle-tag').forEach(tag => {
            tag.style.cursor = 'pointer';
            tag.addEventListener('click', () => {
                triggerVibration(false);
                toggleTrigMode();
            });
        });
        updateCategorySummaryVisibility();
        renderThemePalette();
        fetchRates();
        
        checkSameCurrency();
        updateDisplay();
        updateHistoryButtonUI();
        resetInactivityTimer();
        setTimeout(updateGliders, 80);

        detectLocationCurrency(isFirstTimeUser).then(() => {
            const activeMode = (window.ModeManager && typeof window.ModeManager.getMode === 'function')
                ? window.ModeManager.getMode()
                : (document.body?.dataset?.bcalcMode || 'general');
            if (activeMode === 'travel') {
                if (currentFrom === currentTo) {
                    if (currentTo === 'TWD') selectCurrency('from', 'JPY', flags['JPY']);
                    else selectCurrency('to', 'TWD', flags['TWD']);
                }
                checkSameCurrency();
                updateDisplay();
                setCapsuleCollapsed(window.innerWidth <= 520, { animate: false });
                requestAnimationFrame(() => fitCurrencyLabels());
                return;
            }
            checkSameCurrency();
            updateDisplay();
            const headerArea = document.getElementById('header-area');
            if (currentFrom === currentTo) {
                if (inactivityTimer) clearTimeout(inactivityTimer);
                if (headerArea) setCapsuleCollapsed(true, { animate: false });
            }
        });
        
        setupDragToScroll('result-wrapper');
        setupDragToScroll('formula-wrapper');
        setupDragToScroll('converted-wrapper');

        setupCopyFeature('result-wrapper', () => isEvaluated ? document.getElementById('result-screen').textContent.replace(/,/g, '') : currentInput, 'toastResultCopied');
        setupCopyFeature('formula-wrapper', () => {
            let formulaText = document.getElementById('formula-screen').textContent;
            return formulaText ? formulaText.replace(' =', '') : null;
        }, 'toastFormulaCopied');

        setupToastSwipeDismiss();

        // 通用 PWA Install Prompt 邏輯 (支援 Android, iOS 及 Desktop)
        const setupInstallPrompt = () => {
            const prompt = document.getElementById('ios-install-prompt');
            const closeBtn = document.getElementById('ios-prompt-close');
            if (!prompt || !closeBtn) return;

            let deferredPrompt = null;
            const isStandalone = window.matchMedia('(display-mode: standalone)').matches || ('standalone' in window.navigator && window.navigator.standalone);
            const isDismissed = localStorage.getItem('app_pwa_prompt_dismissed') === 'true';
            const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

            // 監聽 Android/Chrome 的原生的安裝事件
            window.addEventListener('beforeinstallprompt', (e) => {
                e.preventDefault();
                deferredPrompt = e;
                const bodyEl = prompt.querySelector('.ios-prompt-body');
                if (bodyEl && !isIOS) {
                    const hint = (I18N[currentLang] && I18N[currentLang].pwaNativeInstallHint) || "Tap this card to install the app directly to your device.";
                    bodyEl.innerHTML = `<p>${hint}</p>`;
                }
                if (!isStandalone && !isDismissed) {
                    setTimeout(() => { prompt.classList.add('show'); }, 2000);
                }
            });

            // 只有當確定是 iOS 裝置、非 Standalone 模式、未關閉過且未收到原生安裝事件時，才彈出 iOS 安裝教學
            if (!isStandalone && !isDismissed && isIOS) {
                setTimeout(() => {
                    if (!prompt.classList.contains('show') && !deferredPrompt) {
                        prompt.classList.add('show');
                    }
                }, 3000);
            }

            // 點擊彈窗主體：如果是在支援原生觸發安裝的瀏覽器 (Android/Chrome)，記錄點擊觸發系統安裝
            attachSmartTap(prompt, (e) => {
                if (e.target === closeBtn || closeBtn.contains(e.target)) return;
                if (deferredPrompt) {
                    deferredPrompt.prompt();
                    deferredPrompt.userChoice.then((choiceResult) => {
                        if (choiceResult.outcome === 'accepted') {
                            prompt.classList.remove('show');
                        }
                        deferredPrompt = null;
                    });
                }
            });

            attachSmartTap(closeBtn, (e) => {
                e.stopPropagation();
                triggerVibration();
                prompt.classList.remove('show');
                localStorage.setItem('app_pwa_prompt_dismissed', 'true');
            });
        };
        // 智慧日期時間解析輔助函數 (支援西元年、民國年、中文年月日/時分秒與 ISO 格式)
        function parseInvoiceDateToISO(customTimestamp) {
            if (!customTimestamp) return new Date().toISOString();
            if (customTimestamp instanceof Date) {
                return !isNaN(customTimestamp.getTime()) ? customTimestamp.toISOString() : new Date().toISOString();
            }

            let str = String(customTimestamp).trim();
            if (!str) return new Date().toISOString();

            // 1. 檢查民國年格式 (如 113/09/18, 113-09-18, 1130918, 113年9月18日)
            const rocMatch = str.match(/^(1\d{2})[./\-\s年]?(\d{1,2})[./\-\s月]?(\d{1,2})(?:[日\s]*(\d{1,2})[.:點]?(\d{1,2})?(?:[.:秒]?(\d{1,2}))?)?/);
            if (rocMatch) {
                const year = parseInt(rocMatch[1], 10) + 1911;
                const month = parseInt(rocMatch[2], 10) - 1;
                const day = parseInt(rocMatch[3], 10);
                const hour = rocMatch[4] !== undefined ? parseInt(rocMatch[4], 10) : 12;
                const min = rocMatch[5] !== undefined ? parseInt(rocMatch[5], 10) : 0;
                const sec = rocMatch[6] !== undefined ? parseInt(rocMatch[6], 10) : 0;
                const d = new Date(year, month, day, hour, min, sec);
                if (!isNaN(d.getTime())) return d.toISOString();
            }

            // 2. 處理西元年中文或分隔號 (如 2024年09月18日 14點30分50秒 -> 2024-09-18 14:30:50)
            let cleaned = str
                .replace(/年|月/g, '-')
                .replace(/日/g, ' ')
                .replace(/點|時/g, ':')
                .replace(/分/g, ':')
                .replace(/秒/g, '')
                .trim();

            // 3. 西元年匹配 YYYY-MM-DD HH:mm:ss 或 YYYY-MM-DD
            const ymdMatch = cleaned.match(/^(\d{4})[./\-\s](\d{1,2})[./\-\s](\d{1,2})(?:\s+(\d{1,2})[.:](\d{1,2})(?:[.:](\d{1,2}))?)?/);
            if (ymdMatch) {
                const year = parseInt(ymdMatch[1], 10);
                const month = parseInt(ymdMatch[2], 10) - 1;
                const day = parseInt(ymdMatch[3], 10);
                const now = new Date();
                const hour = ymdMatch[4] !== undefined ? parseInt(ymdMatch[4], 10) : now.getHours();
                const min = ymdMatch[5] !== undefined ? parseInt(ymdMatch[5], 10) : now.getMinutes();
                const sec = ymdMatch[6] !== undefined ? parseInt(ymdMatch[6], 10) : now.getSeconds();
                const d = new Date(year, month, day, hour, min, sec);
                if (!isNaN(d.getTime())) return d.toISOString();
            }

            // 4. iOS / Cross-browser safe ISO format (Replace space with 'T')
            const isoClean = str.replace(' ', 'T');
            let d = new Date(isoClean);
            if (!isNaN(d.getTime())) {
                return d.toISOString();
            }

            d = new Date(str);
            if (!isNaN(d.getTime())) {
                return d.toISOString();
            }

            return new Date().toISOString();
        }

        // Expose global helper for AI Scan module
        window.addScannedRecordToHistory = function (name, amount, customTimestamp, category, extraData) {
            if (Array.isArray(calcHistory)) {
                const itemTime = parseInvoiceDateToISO(customTimestamp);
                const itemCat = category || 'other';
                const extra = extraData || {};
                const recObj = {
                    formula: name || '發票明細商品',
                    result: amount,
                    category: itemCat,
                    timestamp: itemTime,
                    addedAt: new Date().toISOString(),
                    currencyFrom: extra.origCurrency || currentFrom,
                    currencyTo: currentTo,
                    convertedResult: extra.twdAmount !== undefined ? extra.twdAmount : amount,
                    nameForeign: extra.nameForeign || name || '',
                    rateToTWD: extra.rateToTWD || 1,
                    location: extra.location || ''
                };
                if (Array.isArray(extra.items) && extra.items.length > 0) {
                    recObj.items = extra.items;
                }
                calcHistory.unshift(recObj);
                trimHistory(500);
                try {
                    saveHistoryStorage();
                } catch (e) {
                    console.error('Save history error:', e);
                }
                if (typeof renderHistory === 'function') {
                    renderHistory();
                }
            }
        };
        window.addScannedReceiptToHistory = window.addScannedRecordToHistory;
        window.showToastMsg = typeof showToastMsg === 'function' ? showToastMsg : function(msg) { alert(msg); };
        window.toggleMenu = toggleMenu;
        window.updateGliders = updateGliders;

        // 🔗 提供給 AI 辨識、歷史紀錄或第三方模組的乾淨解耦狀態寫入 API
        window.setCalculatorValue = function(val, isEval = true) {
            CalcStore.set('isEvaluated', isEval);
            CalcStore.set('currentInput', String(val));
        };
        window.loadRecordToCalculator = function(val) {
            window.setCalculatorValue(val, true);
        };

        // 🎙️ 自然語音數字與算式解析輔助函數（支援國語、台語閩南語及中英文混合數字）
        function parseZhNumber(str) {
            if (!str) return 0;
            // 包含國語與台語常用同音/異體數字映射 (如 兩/liang/nn̄g, 空/khòng=0, 箍=元)
            const zhNumMap = {
                '零':0, '空':0, '一':1, '二':2, '兩':2, '倆':2, '三':3, '四':4, '五':5, '六':6, '七':7, '八':8, '九':9,
                '0':0, '1':1, '2':2, '3':3, '4':4, '5':5, '6':6, '7':7, '8':8, '9':9
            };
            let total = 0, section = 0, current = 0;
            for (let char of str) {
                if (zhNumMap[char] !== undefined) {
                    current = zhNumMap[char];
                } else if (char === '十' || char === '拾') {
                    section += (current || 1) * 10;
                    current = 0;
                } else if (char === '百' || char === '佰') {
                    section += (current || 1) * 100;
                    current = 0;
                } else if (char === '千' || char === '仟') {
                    section += (current || 1) * 1000;
                    current = 0;
                } else if (char === '萬') {
                    total += (section + current) * 10000;
                    section = 0;
                    current = 0;
                } else if (char === '億') {
                    total += (section + current) * 100000000;
                    section = 0;
                    current = 0;
                }
            }
            return total + section + current;
        }

        function normalizeChineseNumbers(text) {
            if (!text) return '';
            let s = text;
            // 台語/英文常用貨幣與單位同義替換
            s = s.replace(/(?:箍|個字|kho͘)/gi, '元');
            // 中文數字轉換
            return s.replace(/[零空一二兩倆三四五六七八九十拾百佰千仟萬億]+/g, m => {
                const val = parseZhNumber(m);
                return val > 0 ? val.toString() : m;
            });
        }

        function parseVoiceExpression(rawText) {
            if (!rawText) return null;
            let s = rawText.trim();
            // 全形轉半形
            s = s.replace(/[\uff01-\uff5e]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xfee0));
            // 中文數字轉換
            s = normalizeChineseNumbers(s);

            // 輔助函式：僅對切出的算式字串進行數學運算符轉換，絕不干擾品名字串
            function formatMathExpression(exprStr) {
                if (!exprStr) return '';
                let res = exprStr.replace(/元|塊錢|塊/g, '').trim();
                // 根號 / 跟號 / 開根號
                res = res.replace(/(?:根號|跟號|開根號|開根|平方根)\s*([0-9.]+)/g, (m, p) => 'sqrt(' + p + ')');
                // 平方 / 立方
                res = res.replace(/([0-9.]+)\s*(?:的)?平方/g, (m, p) => '(' + p + '^2)');
                res = res.replace(/([0-9.]+)\s*(?:的)?立方/g, (m, p) => '(' + p + '^3)');
                // 運算符號（加減乘除次方）
                res = res.replace(/加/g, ' + ')
                         .replace(/減/g, ' - ')
                         .replace(/乘(?:以)?/g, ' * ')
                         .replace(/除(?:以)?/g, ' / ')
                         .replace(/次(?:方)?/g, ' ^ ');
                return res.trim();
            }

            function tryEvaluate(expr) {
                try {
                    if (window.math && typeof window.math.evaluate === 'function') {
                        const val = window.math.evaluate(expr);
                        if (typeof val === 'number' && !isNaN(val) && val > 0) {
                            return Math.round(val * 100) / 100;
                        }
                    }
                } catch(e) {}
                return null;
            }

            // 模式 1：品名在前方，算式/金額在後方（如：便當 50加跟號10000元、除臭劑 120元、加沙茶牛肉 150）
            // 以第一個數字或根號運算詞作為切分點，品名保留原文字，僅對後續字串進行運算符替換
            const firstMathIdx = s.search(/\d|根號|跟號|開根號|開根|平方根/);
            if (firstMathIdx !== -1) {
                let item = s.slice(0, firstMathIdx).replace(/元|塊錢|塊/g, '').trim();
                let rawExpr = s.slice(firstMathIdx);
                let expr = formatMathExpression(rawExpr);
                const val = tryEvaluate(expr);
                if (val !== null) {
                    return { item: item || '語音速記', amount: val, expr: expr };
                }
            }

            // 模式 2：算式在前方，品名在後方（如：50加根號10000元 便當、35乘以3 咖啡）
            // 抓取開頭由數字、中文運算詞、數學符號組成的區段
            const mathPrefixMatch = s.match(/^([\d\.\s\+\-\*\/\(\)\^\%]|sqrt|根號|跟號|開根號|開根|平方根|平方|立方|加|減|乘(?:以)?|除(?:以)?|次(?:方)?)+/);
            if (mathPrefixMatch && mathPrefixMatch[0].trim()) {
                const rawExpr = mathPrefixMatch[0];
                let expr = formatMathExpression(rawExpr);
                let item = s.slice(rawExpr.length).replace(/元|塊錢|塊/g, '').trim();
                const val = tryEvaluate(expr);
                if (val !== null) {
                    return { item: item || '語音速記', amount: val, expr: expr };
                }
            }

            return null;
        }

        // 🎙️ 語音相對日期與時間智慧解析函數 (支援昨天、前天、大前天、今天、特定時段/幾點)
        function parseVoiceRelativeDateTime(rawText) {
            if (!rawText) return { cleanText: '', timestamp: null, dateDisplay: null };
            let text = rawText.trim();
            const now = new Date();
            let targetDate = new Date(now.getTime());
            let hasDate = false;
            let dateLabel = '';

            // 1. 相對日期匹配（繁體中文與英文）
            if (/(?:大前天|three days ago)/i.test(text)) {
                targetDate.setDate(targetDate.getDate() - 3);
                text = text.replace(/大前天|three days ago/gi, ' ');
                hasDate = true;
                dateLabel = '大前天';
            } else if (/(?:前天|day before yesterday)/i.test(text)) {
                targetDate.setDate(targetDate.getDate() - 2);
                text = text.replace(/前天|day before yesterday/gi, ' ');
                hasDate = true;
                dateLabel = '前天';
            } else if (/(?:昨天|昨日|yesterday)/i.test(text)) {
                targetDate.setDate(targetDate.getDate() - 1);
                text = text.replace(/昨天|昨日|yesterday/gi, ' ');
                hasDate = true;
                dateLabel = '昨天';
            } else if (/(?:今天|今日|today)/i.test(text)) {
                text = text.replace(/今天|今日|today/gi, ' ');
                hasDate = true;
                dateLabel = '今天';
            } else {
                // 檢查「X天前」如 3天前、3 days ago
                const daysAgoMatch = text.match(/(\d+)\s*(?:天|日)?\s*(?:前|ago)/i);
                if (daysAgoMatch) {
                    const days = parseInt(daysAgoMatch[1], 10);
                    if (!isNaN(days) && days > 0) {
                        targetDate.setDate(targetDate.getDate() - days);
                        text = text.replace(daysAgoMatch[0], ' ');
                        hasDate = true;
                        dateLabel = `${days}天前`;
                    }
                }
            }

            // 2. 具體時間/時段解析（如：早上/morning、中午/noon、下午/afternoon、晚上/night、宵夜、HH點MM分）
            let hasTime = false;
            const hourMinMatch = text.match(/(?:(?:早上|上午|下午|晚上|中午|凌晨)?\s*)?(\d{1,2})\s*(?:點|時|:)(?:\s*(\d{1,2})\s*(?:分)?)?/);
            if (hourMinMatch) {
                let h = parseInt(hourMinMatch[1], 10);
                const m = hourMinMatch[2] ? parseInt(hourMinMatch[2], 10) : 0;
                if (/(?:下午|晚上|pm|afternoon|night)/i.test(text) && h < 12) h += 12;
                if (/凌晨/.test(text) && h === 12) h = 0;
                if (h >= 0 && h < 24 && m >= 0 && m < 60) {
                    targetDate.setHours(h, m, 0, 0);
                    hasTime = true;
                    text = text.replace(hourMinMatch[0], ' ');
                }
            } else if (/(?:早上|上午|早餐|morning|breakfast)/i.test(text)) {
                targetDate.setHours(8, 30, 0, 0);
                text = text.replace(/早上|上午|morning|breakfast/gi, ' ');
                hasTime = true;
            } else if (/(?:中午|午餐|中午時候|noon|lunch)/i.test(text)) {
                targetDate.setHours(12, 30, 0, 0);
                text = text.replace(/中午時候|中午|noon|lunch/gi, ' ');
                hasTime = true;
            } else if (/(?:下午|下午茶|afternoon)/i.test(text)) {
                targetDate.setHours(15, 30, 0, 0);
                text = text.replace(/下午茶|下午|afternoon/gi, ' ');
                hasTime = true;
            } else if (/(?:晚上|晚間|night|evening)/i.test(text)) {
                targetDate.setHours(19, 0, 0, 0);
                text = text.replace(/晚上|晚間|night|evening/gi, ' ');
                hasTime = true;
            } else if (/(?:宵夜|半夜|凌晨|midnight)/i.test(text)) {
                targetDate.setHours(23, 30, 0, 0);
                text = text.replace(/宵夜|半夜|凌晨|midnight/gi, ' ');
                hasTime = true;
            } else if (/(?:晚餐|dinner)/i.test(text)) {
                targetDate.setHours(19, 0, 0, 0);
                hasTime = true;
            } else if (/(?:午餐)/i.test(text)) {
                targetDate.setHours(12, 30, 0, 0);
                hasTime = true;
            } else if (/(?:早餐)/i.test(text)) {
                targetDate.setHours(8, 30, 0, 0);
                hasTime = true;
            }

            // 清理常見口語贅動詞與連接詞（例如：昨天「買」便當、晚餐「吃/買/花」500塊 -> 剔除「吃/買/花」等贅詞）
            let clean = text.replace(/\s+/g, ' ').trim();
            clean = clean.replace(/^(?:買了|買個|買|吃了|吃個|吃|喝了|喝|花了|花|叫了|叫|點了|點)\s*/, '');
            clean = clean.replace(/\s*(?:買了|買個|買|吃了|吃個|吃|喝了|喝|花了|花|叫了|叫|點了|點)$/, '');
            clean = clean.replace(/(?:買了|買個|買|吃了|吃個|吃|喝了|喝|花了|花|叫了|叫|點了|點|算|大概|約|總共|共)\s*(\d+)/, '$1');

            return {
                cleanText: clean.trim(),
                timestamp: (hasDate || hasTime) ? targetDate.toISOString() : null,
                dateDisplay: hasDate ? dateLabel : null
            };
        }

        // 調用 Gemini API 解析自然語音句子（支援繁體中文與中英文混雜 Chinglish 理解）
        async function parseVoiceWithGeminiApi(text) {
            const apiKey = (typeof window.getGeminiKey === 'function') ? window.getGeminiKey() : (localStorage.getItem('calc_gemini_api_key') || '');
            const todayStr = new Date().toISOString().slice(0, 10);

            const prompt = `你是一個精通繁體中文與中英文混雜（Chinglish / Code-Switching，例如「買 coffee 120 加 donut 50」、「晚餐吃 500 塊」）的記帳語意助理。
請解析使用者說出的語音記帳內容，辨識出：
1. 品名 (item: 清潔的商品純名詞，例如「晚餐」、「咖啡」或品牌名，嚴格剔除「吃」、「買」、「喝」等動詞贅字，並移除時間詞彙)
2. 計算算式與最終計算金額數值 (amount: 必須是純數字，若有數學運算如「35乘3」、「加」請計算出最終結果)
3. 消費分類 (category: food | shopping | transport | other)
4. 發生日期時間 (date: 請以西元 YYYY-MM-DD HH:mm:ss 格式回傳，基準今天為 ${todayStr}。若有「昨天/yesterday」、「前天」、「今天/today」、「中午/noon」、「晚上」等詞彙請推算對應時間；若未特別提及時間，請填入 null)。

請僅回傳 JSON 格式，嚴格禁止任何多餘文字或 markdown 標籤：
{"item":"便當","amount":150,"category":"food","date":"2026-10-17 12:30:00"}`;

            const requestBody = {
                contents: [{
                    parts: [
                        { text: prompt + '\n\n語音文字："' + text + '"' }
                    ]
                }],
                generationConfig: {
                    response_mime_type: 'application/json'
                }
            };

            const proxyBaseUrl = (window.location.hostname === 'premium-business-calculator.vercel.app')
                ? ''
                : 'https://premium-business-calculator.vercel.app';

            const models = ['gemini-flash-lite-latest', 'gemini-flash-latest'];
            for (const model of models) {
                try {
                    const url = apiKey
                        ? `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`
                        : `${proxyBaseUrl}/api/gemini?model=${encodeURIComponent(model)}`;
                    const headers = { 'Content-Type': 'application/json' };
                    if (apiKey) headers['x-goog-api-key'] = apiKey;

                    const res = await fetch(url, {
                        method: 'POST',
                        headers,
                        body: JSON.stringify(requestBody)
                    });
                    if (res.ok) {
                        const data = await res.json();
                        const parts = data.candidates?.[0]?.content?.parts || [];
                        const textPart = parts.find(p => p.text && !p.thought) || parts[0];
                        if (textPart && textPart.text) {
                            let clean = textPart.text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
                            const parsed = JSON.parse(clean);
                            if (parsed && typeof parsed.amount === 'number' && !isNaN(parsed.amount) && parsed.amount > 0) {
                                return parsed;
                            }
                        }
                    }
                } catch (e) {
                    console.warn('[Gemini 語音解析] 嘗試模型出錯:', model, e);
                }
            }
            return null;
        }

        // 🎙️ 人性化 Google 助理 / URL 語音捷徑記帳解析引擎
        async function handleVoiceUrlParams() {
            try {
                const urlParams = new URLSearchParams(window.location.search);
                // 支援多種常見參數名：item / name / note / memo / text / desc
                const rawItem = urlParams.get('item') || urlParams.get('name') || urlParams.get('note') || urlParams.get('memo') || urlParams.get('text') || urlParams.get('desc') || '';
                // 支援多種常見金額參數名：amount / price / cost / val / num
                const rawAmount = urlParams.get('amount') || urlParams.get('price') || urlParams.get('cost') || urlParams.get('val') || urlParams.get('num') || '';
                const rawCat = urlParams.get('category') || urlParams.get('cat') || '';
                const rawTime = urlParams.get('time') || urlParams.get('date') || '';

                if (!rawItem && !rawAmount) return;

                let itemName = rawItem.trim();
                let amountVal = null;
                let category = 'other';
                let resolvedTimestamp = rawTime ? parseInvoiceDateToISO(rawTime) : null;

                // 0. 本地先抽取「昨天/前天/今天/幾點」等時間資訊
                const dateRes = parseVoiceRelativeDateTime(itemName);
                if (dateRes && dateRes.timestamp) {
                    resolvedTimestamp = dateRes.timestamp;
                    itemName = dateRes.cleanText;
                }

                // 1. 先嘗試自然語言表達式解析（例如：便當50加跟號10000）
                const exprRes = parseVoiceExpression(itemName);
                if (exprRes) {
                    itemName = exprRes.item;
                    amountVal = exprRes.amount;
                } else if (!rawAmount && itemName) {
                    // 若本地算式未能解析且有 API Key，嘗試 Gemini AI 深度解析（支援中英文混雜與台語）
                    if (itemName.length >= 2) {
                        const aiRes = await parseVoiceWithGeminiApi(rawItem);
                        if (aiRes) {
                            itemName = aiRes.item || itemName;
                            amountVal = aiRes.amount;
                            if (aiRes.category) category = aiRes.category;
                            if (aiRes.date) {
                                resolvedTimestamp = parseInvoiceDateToISO(aiRes.date);
                            }
                        }
                    }

                    if (amountVal === null) {
                        const matchNum = itemName.match(/(\d+(?:\.\d+)?)/);
                        if (matchNum) {
                            amountVal = parseFloat(matchNum[1]);
                            itemName = itemName.replace(matchNum[1], '').replace(/元|塊錢|塊/g, '').trim();
                            itemName = itemName.replace(/^(?:買了|買個|買|吃了|吃個|吃|喝了|喝|花了|花|開了|開|叫了|叫|點了|點|搭了|搭|坐了|坐)\s*/, '');
                            itemName = itemName.replace(/\s*(?:買了|買個|買|吃了|吃個|吃|喝了|喝|花了|花|開了|開|叫了|叫|點了|點|搭了|搭|坐了|坐)$/, '').trim();
                        }
                    }
                } else if (rawAmount) {
                    const numMatch = String(rawAmount).match(/(\d+(?:\.\d+)?)/);
                    if (numMatch) {
                        amountVal = parseFloat(numMatch[1]);
                    }
                }

                if (!itemName) itemName = '語音速記';
                if (amountVal === null || isNaN(amountVal) || amountVal <= 0) return;

                // 2. 人性化分類自動推論
                const lowerCat = rawCat.toLowerCase();
                if (category === 'other') {
                    if (lowerCat.includes('food') || lowerCat.includes('食') || lowerCat.includes('餐') || /午餐|晚餐|早餐|飲料|咖啡|便當|麵|飯|小吃|餐廳|宵夜|點心|水果|奶茶/.test(itemName)) {
                        category = 'food';
                    } else if (lowerCat.includes('shop') || lowerCat.includes('購') || /買|衣服|鞋|超市|超商|全家|7-11|藥妝|玩具|日用品|禮物/.test(itemName)) {
                        category = 'shopping';
                    } else if (lowerCat.includes('trans') || lowerCat.includes('行') || /車|捷運|公車|高鐵|計程車|Uber|加油|停車|機車|路邊/.test(itemName)) {
                        category = 'transport';
                    } else if (rawCat) {
                        category = rawCat;
                    }
                }

                // 3. 自動寫入歷史紀錄
                const finalTimestamp = resolvedTimestamp || new Date().toISOString();
                const formattedRes = amountVal.toString();
                calcHistory.unshift({
                    formula: itemName,
                    result: formattedRes,
                    category: category,
                    timestamp: finalTimestamp,
                    addedAt: new Date().toISOString(),
                    currencyFrom: currentFrom,
                    currencyTo: currentTo,
                    convertedResult: parseFloat(convertHistoryAmount(amountVal, currentFrom, currentTo).toFixed(decimals + 2)),
                    isTaxExcluded: isTaxExcluded,
                    taxRate: customTaxRates[currentFrom] || 0
                });
                trimHistory(500);
                saveHistoryStorage();
                if (typeof updateHistoryButtonUI === 'function') updateHistoryButtonUI();
                if (typeof renderHistory === 'function') renderHistory();

                // 4. 超親切人性化 Toast 提示與音效觸覺回饋
                setTimeout(() => {
                    triggerVibration(false);
                    const catLabel = category === 'food' ? '食' : (category === 'shopping' ? '購物' : (category === 'transport' ? '行' : '其他'));
                    showToastMsg(`已記帳：${itemName} · ${catLabel} $${amountVal}`);
                }, 300);

                // 5. 潔癖式清理 URL（移除 query string，避免使用者重新整理網頁時重複記帳）
                if (window.history && window.history.replaceState) {
                    const cleanUrl = window.location.protocol + "//" + window.location.host + window.location.pathname;
                    window.history.replaceState({ path: cleanUrl }, '', cleanUrl);
                }
            } catch (err) {
                console.error('Voice URL parsing error:', err);
            }
        }

        // 觸發 URL 語音參數檢測
        setTimeout(handleVoiceUrlParams, 500);

        // 🎙️ 點擊頂部語音按鈕 (#btn-voice-rec)：啟動瀏覽器原生 Web Speech API 語音辨識與實時對話框 Modal
        const voiceBtn = document.getElementById('btn-voice-rec');
        const voiceModal = document.getElementById('voice-modal');
        const voiceInputItem = document.getElementById('voice-input-item');
        const voiceInputAmount = document.getElementById('voice-input-amount');
        const voiceInputDate = document.getElementById('voice-input-date');
        const voiceInputTime = document.getElementById('voice-input-time');
        const voiceTimeTag = document.getElementById('voice-time-tag');
        const voiceRawText = document.getElementById('voice-raw-text');
        const voiceHint = document.getElementById('voice-parsed-hint');
        const voiceCancelBtn = document.getElementById('btn-voice-modal-cancel');
        const voiceConfirmBtn = document.getElementById('btn-voice-modal-confirm');
        const voiceCatChips = document.querySelectorAll('.voice-cat-chip');

        let selectedVoiceCategory = 'food';
        let customVoiceTimestamp = null;
        let customVoiceDateLabel = '';

        const voiceDateDisplay = document.getElementById('voice-date-display');
        const voiceTimeDisplay = document.getElementById('voice-time-display');
        const voiceDateTrigger = document.getElementById('voice-date-trigger');
        const voiceTimeTrigger = document.getElementById('voice-time-trigger');
        const voiceCalendarPopover = document.getElementById('voice-calendar-popover');
        const voiceTimePopover = document.getElementById('voice-time-popover');

        // 當前選擇日期物件
        let currentModalDate = new Date();
        // 當前日曆檢視中的年/月
        let calendarViewYear = currentModalDate.getFullYear();
        let calendarViewMonth = currentModalDate.getMonth(); // 0-11

        function formatDisplayDate(d) {
            const pad = n => String(n).padStart(2, '0');
            return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}`;
        }

        function formatDisplayTime(d) {
            let h = d.getHours();
            const m = String(d.getMinutes()).padStart(2, '0');
            const isZh = currentLang === 'zh';
            const ampm = h >= 12 ? (isZh ? '下午' : 'PM') : (isZh ? '上午' : 'AM');
            h = h % 12;
            if (h === 0) h = 12;
            return `${ampm} ${String(h).padStart(2, '0')}:${m}`;
        }

        function toDateString(dateObj) {
            const d = dateObj || new Date();
            const pad = n => String(n).padStart(2, '0');
            return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
        }

        function toTimeString(dateObj) {
            const d = dateObj || new Date();
            const pad = n => String(n).padStart(2, '0');
            return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
        }

        function setVoiceModalTime(isoString, label, shouldHighlightWheel = true) {
            const d = isoString ? new Date(isoString) : new Date();
            currentModalDate = new Date(d);
            calendarViewYear = currentModalDate.getFullYear();
            calendarViewMonth = currentModalDate.getMonth();

            if (voiceInputDate) voiceInputDate.value = toDateString(d);
            if (voiceInputTime) voiceInputTime.value = toTimeString(d);
            if (voiceDateDisplay) voiceDateDisplay.textContent = formatDisplayDate(d);
            if (voiceTimeDisplay) voiceTimeDisplay.textContent = formatDisplayTime(d);

            if (voiceTimeTag) {
                const dict = I18N[currentLang] || {};
                if (label) {
                    voiceTimeTag.textContent = label;
                    voiceTimeTag.style.display = 'inline-block';
                } else {
                    const todayStr = new Date().toDateString();
                    if (d.toDateString() === todayStr) {
                        voiceTimeTag.textContent = dict.voiceTimeToday || 'Today';
                    } else {
                        const diffDays = Math.round((new Date().setHours(0,0,0,0) - new Date(d).setHours(0,0,0,0)) / (86400000));
                        if (diffDays === 1) voiceTimeTag.textContent = dict.voiceTimeYesterday || 'Yesterday';
                        else if (diffDays === 2) voiceTimeTag.textContent = dict.voiceTimeDayBefore || '2d ago';
                        else if (diffDays > 2) voiceTimeTag.textContent = (dict.voiceDaysAgo || '{d}d ago').replace('{d}', diffDays);
                        else voiceTimeTag.textContent = `${d.getMonth()+1}/${d.getDate()}`;
                    }
                    voiceTimeTag.style.display = 'inline-block';
                }
            }
            renderCustomCalendar();
            if (shouldHighlightWheel) {
                highlightTimePicker();
            }
        }

        function closeAllPickers() {
            if (voiceCalendarPopover) voiceCalendarPopover.style.display = 'none';
            if (voiceTimePopover) voiceTimePopover.style.display = 'none';
        }

        // 🌟 渲染毛玻璃月曆
        function renderCustomCalendar() {
            const daysContainer = document.getElementById('vpick-calendar-days');
            const monthTitle = document.getElementById('vpick-cal-month-title');
            if (!daysContainer || !monthTitle) return;

            monthTitle.textContent = currentLang === 'zh'
                ? `${calendarViewYear} 年 ${calendarViewMonth + 1} 月`
                : new Date(calendarViewYear, calendarViewMonth, 1).toLocaleString('en-US', { month: 'long', year: 'numeric' });
            const weekdaysEl = voiceCalendarPopover?.querySelector('.vpick-weekdays');
            if (weekdaysEl) {
                const days = currentLang === 'zh'
                    ? ['日', '一', '二', '三', '四', '五', '六']
                    : ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
                weekdaysEl.innerHTML = days.map(d => `<span>${d}</span>`).join('');
            }
            daysContainer.innerHTML = '';

            const firstDayIndex = new Date(calendarViewYear, calendarViewMonth, 1).getDay();
            const lastDate = new Date(calendarViewYear, calendarViewMonth + 1, 0).getDate();
            const prevLastDate = new Date(calendarViewYear, calendarViewMonth, 0).getDate();

            // 上個月多出的幾天
            for (let i = firstDayIndex; i > 0; i--) {
                const dayDiv = document.createElement('div');
                dayDiv.className = 'vpick-day other-month';
                dayDiv.textContent = prevLastDate - i + 1;
                daysContainer.appendChild(dayDiv);
            }

            const today = new Date();
            for (let day = 1; day <= lastDate; day++) {
                const dayDiv = document.createElement('div');
                dayDiv.className = 'vpick-day';
                dayDiv.textContent = day;

                const isToday = today.getFullYear() === calendarViewYear &&
                                today.getMonth() === calendarViewMonth &&
                                today.getDate() === day;
                if (isToday) dayDiv.classList.add('today');

                const isSelected = currentModalDate.getFullYear() === calendarViewYear &&
                                  currentModalDate.getMonth() === calendarViewMonth &&
                                  currentModalDate.getDate() === day;
                if (isSelected) dayDiv.classList.add('active');

                dayDiv.addEventListener('click', (e) => {
                    e.stopPropagation();
                    triggerVibration(false);
                    currentModalDate.setFullYear(calendarViewYear, calendarViewMonth, day);
                    customVoiceTimestamp = currentModalDate.toISOString();
                    setVoiceModalTime(customVoiceTimestamp);
                    closeAllPickers();
                });

                daysContainer.appendChild(dayDiv);
            }

            // 更新快捷前天/昨天/今天晶片 active 狀態
            const chips = document.querySelectorAll('.vpick-quick-chip[data-offset]');
            const diffDays = Math.round((new Date().setHours(0,0,0,0) - new Date(currentModalDate).setHours(0,0,0,0)) / 86400000);
            chips.forEach(chip => {
                const offset = parseInt(chip.dataset.offset, 10);
                if (-offset === diffDays) chip.classList.add('active');
                else chip.classList.remove('active');
            });
        }

        // 月曆導覽
        const calPrevBtn = document.getElementById('vpick-cal-prev');
        const calNextBtn = document.getElementById('vpick-cal-next');
        if (calPrevBtn) {
            calPrevBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                triggerVibration(false);
                calendarViewMonth--;
                if (calendarViewMonth < 0) {
                    calendarViewMonth = 11;
                    calendarViewYear--;
                }
                renderCustomCalendar();
            });
        }
        if (calNextBtn) {
            calNextBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                triggerVibration(false);
                calendarViewMonth++;
                if (calendarViewMonth > 11) {
                    calendarViewMonth = 0;
                    calendarViewYear++;
                }
                renderCustomCalendar();
            });
        }

        // 月曆快捷標籤 (前天 / 昨天 / 今天)
        document.querySelectorAll('.vpick-quick-chip[data-offset]').forEach(chip => {
            chip.addEventListener('click', (e) => {
                e.stopPropagation();
                triggerVibration(false);
                const offset = parseInt(chip.dataset.offset, 10);
                const targetD = new Date();
                targetD.setDate(targetD.getDate() + offset);
                currentModalDate.setFullYear(targetD.getFullYear(), targetD.getMonth(), targetD.getDate());
                calendarViewYear = currentModalDate.getFullYear();
                calendarViewMonth = currentModalDate.getMonth();
                customVoiceTimestamp = currentModalDate.toISOString();
                setVoiceModalTime(customVoiceTimestamp);
                closeAllPickers();
            });
        });

        // 🌟 初始化時間選擇面板與滾輪滾動拖曳觸覺監聽
        let isProgrammaticScroll = false;
        let lastScrolledHour = null;
        let lastScrolledMin = null;
        let lastScrolledAmpm = null;

        function initTimePickerDOM() {
            const hoursCol = document.getElementById('vpick-time-hours');
            const minsCol = document.getElementById('vpick-time-minutes');
            const ampmCol = document.getElementById('vpick-time-ampm');
            if (!hoursCol || !minsCol || hoursCol.children.length > 0) return;

            // 1-12 小時
            for (let h = 1; h <= 12; h++) {
                const item = document.createElement('div');
                item.className = 'vpick-time-item';
                item.dataset.val = h;
                item.textContent = String(h).padStart(2, '0') + ' 點';
                item.addEventListener('click', () => {
                    scrollWheelToItem(hoursCol, item, true);
                });
                hoursCol.appendChild(item);
            }

            // 00-59 分鐘
            for (let m = 0; m < 60; m++) {
                const item = document.createElement('div');
                item.className = 'vpick-time-item';
                item.dataset.val = m;
                item.textContent = String(m).padStart(2, '0') + ' 分';
                item.addEventListener('click', () => {
                    scrollWheelToItem(minsCol, item, true);
                });
                minsCol.appendChild(item);
            }

            // 點擊 AM/PM 項目
            if (ampmCol) {
                ampmCol.querySelectorAll('.vpick-time-item').forEach(item => {
                    item.addEventListener('click', () => {
                        scrollWheelToItem(ampmCol, item, true);
                    });
                });
            }

            // 綁定各輪盤滑動 / 拖曳監聽器 (支援手機觸控 drag、滾輪與 inertia momentum)
            setupWheelScrollListener(ampmCol, (activeItem) => {
                const val = activeItem.dataset.val;
                if (val !== lastScrolledAmpm) {
                    lastScrolledAmpm = val;
                    triggerVibration(false); // 觸覺齒輪感回饋
                }
                let curH = currentModalDate.getHours();
                if (val === 'PM' && curH < 12) curH += 12;
                else if (val === 'AM' && curH >= 12) curH -= 12;
                currentModalDate.setHours(curH);
                customVoiceTimestamp = currentModalDate.toISOString();
                setVoiceModalTime(customVoiceTimestamp, '', false); // 不重新觸發 scroll
            });

            setupWheelScrollListener(hoursCol, (activeItem) => {
                const h = parseInt(activeItem.dataset.val, 10);
                if (h !== lastScrolledHour) {
                    lastScrolledHour = h;
                    triggerVibration(false); // 觸覺齒輪感回饋
                }
                const isPM = document.querySelector('#vpick-time-ampm .active')?.dataset.val === 'PM';
                let hour24 = h;
                if (isPM && h < 12) hour24 += 12;
                if (!isPM && h === 12) hour24 = 0;
                currentModalDate.setHours(hour24);
                customVoiceTimestamp = currentModalDate.toISOString();
                setVoiceModalTime(customVoiceTimestamp, '', false);
            });

            setupWheelScrollListener(minsCol, (activeItem) => {
                const m = parseInt(activeItem.dataset.val, 10);
                if (m !== lastScrolledMin) {
                    lastScrolledMin = m;
                    triggerVibration(false); // 觸覺齒輪感回饋
                }
                currentModalDate.setMinutes(m);
                customVoiceTimestamp = currentModalDate.toISOString();
                setVoiceModalTime(customVoiceTimestamp, '', false);
            });

            // 現在時間按鈕
            const timeNowBtn = document.getElementById('vpick-time-now');
            if (timeNowBtn) {
                timeNowBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    triggerVibration(false);
                    const now = new Date();
                    currentModalDate.setHours(now.getHours(), now.getMinutes());
                    customVoiceTimestamp = currentModalDate.toISOString();
                    setVoiceModalTime(customVoiceTimestamp);
                });
            }

            // 確定按鈕
            const timeDoneBtn = document.getElementById('vpick-time-done');
            if (timeDoneBtn) {
                timeDoneBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    triggerVibration(false);
                    closeAllPickers();
                });
            }
        }

        // 計算滾輪中央最接近的 item 並高亮，觸發回調，並支援【電腦滑鼠按住拖曳】與【滑鼠滾輪滾動】
        function setupWheelScrollListener(colEl, onSelectCallback) {
            if (!colEl) return;
            let scrollTimer = null;

            // 1. 原生 scroll 監聽（監控中央 item 與觸發齒輪回饋）
            colEl.addEventListener('scroll', () => {
                if (isProgrammaticScroll) return;

                const colRect = colEl.getBoundingClientRect();
                const centerY = colRect.top + colRect.height / 2;
                const items = colEl.querySelectorAll('.vpick-time-item');

                let closestItem = null;
                let minDiff = Infinity;

                items.forEach(item => {
                    const itemRect = item.getBoundingClientRect();
                    const itemCenterY = itemRect.top + itemRect.height / 2;
                    const diff = Math.abs(centerY - itemCenterY);
                    if (diff < minDiff) {
                        minDiff = diff;
                        closestItem = item;
                    }
                });

                if (closestItem && !closestItem.classList.contains('active')) {
                    items.forEach(it => it.classList.remove('active'));
                    closestItem.classList.add('active');
                    if (typeof onSelectCallback === 'function') {
                        onSelectCallback(closestItem);
                    }
                }

                // 拖曳結束時防抖吸附對齊
                clearTimeout(scrollTimer);
                scrollTimer = setTimeout(() => {
                    if (closestItem && minDiff > 2) {
                        scrollWheelToItem(colEl, closestItem, false);
                    }
                }, 120);
            }, { passive: true });

            // 2. 🖱️ 電腦滑鼠按住拖曳 (Mouse Drag to Scroll)
            let isMouseDown = false;
            let startY = 0;
            let scrollTopStart = 0;
            let hasMoved = false;

            colEl.addEventListener('mousedown', (e) => {
                // 僅響應滑鼠左鍵
                if (e.button !== 0) return;
                isMouseDown = true;
                hasMoved = false;
                startY = e.pageY - colEl.offsetTop;
                scrollTopStart = colEl.scrollTop;
                colEl.classList.add('is-dragging');
            });

            window.addEventListener('mousemove', (e) => {
                if (!isMouseDown) return;
                e.preventDefault();
                const y = e.pageY - colEl.offsetTop;
                const walk = (y - startY) * 1.2; // 拖曳靈敏度倍率
                if (Math.abs(walk) > 3) {
                    hasMoved = true;
                }
                colEl.scrollTop = scrollTopStart - walk;
            });

            window.addEventListener('mouseup', () => {
                if (!isMouseDown) return;
                isMouseDown = false;
                colEl.classList.remove('is-dragging');
                // 結束拖曳後，自動吸附至最近的中央刻度
                if (hasMoved) {
                    setTimeout(() => {
                        snapWheelToCenter(colEl);
                    }, 20);
                }
            });

            // 3. 🖱️ 支援電腦滑鼠直覺滾輪滾動
            colEl.addEventListener('wheel', (e) => {
                e.preventDefault();
                colEl.scrollTop += e.deltaY;
            }, { passive: false });
        }

        function snapWheelToCenter(colEl) {
            if (!colEl) return;
            const colRect = colEl.getBoundingClientRect();
            const centerY = colRect.top + colRect.height / 2;
            const items = colEl.querySelectorAll('.vpick-time-item');
            let closestItem = null;
            let minDiff = Infinity;
            items.forEach(item => {
                const itemRect = item.getBoundingClientRect();
                const diff = Math.abs(centerY - (itemRect.top + itemRect.height / 2));
                if (diff < minDiff) {
                    minDiff = diff;
                    closestItem = item;
                }
            });
            if (closestItem) {
                scrollWheelToItem(colEl, closestItem, true);
            }
        }

        function scrollWheelToItem(colEl, itemEl, smooth = true) {
            if (!colEl || !itemEl) return;
            isProgrammaticScroll = true;
            const targetTop = itemEl.offsetTop - (colEl.clientHeight / 2) + (itemEl.clientHeight / 2);
            colEl.scrollTo({
                top: Math.max(0, targetTop),
                behavior: smooth ? 'smooth' : 'auto'
            });
            colEl.querySelectorAll('.vpick-time-item').forEach(it => it.classList.remove('active'));
            itemEl.classList.add('active');
            setTimeout(() => { isProgrammaticScroll = false; }, smooth ? 260 : 30);
        }

        function highlightTimePicker() {
            initTimePickerDOM();
            const h = currentModalDate.getHours();
            const m = currentModalDate.getMinutes();
            const isPM = h >= 12;
            let displayH = h % 12;
            if (displayH === 0) displayH = 12;

            // AM/PM
            const ampmCol = document.getElementById('vpick-time-ampm');
            if (ampmCol) {
                const targetVal = isPM ? 'PM' : 'AM';
                const activeAmpm = ampmCol.querySelector(`.vpick-time-item[data-val="${targetVal}"]`);
                if (activeAmpm) scrollWheelToItem(ampmCol, activeAmpm, false);
            }

            // 小時
            const hoursCol = document.getElementById('vpick-time-hours');
            if (hoursCol) {
                const activeH = hoursCol.querySelector(`.vpick-time-item[data-val="${displayH}"]`);
                if (activeH) scrollWheelToItem(hoursCol, activeH, false);
            }

            // 分鐘
            const minsCol = document.getElementById('vpick-time-minutes');
            if (minsCol) {
                const activeM = minsCol.querySelector(`.vpick-time-item[data-val="${m}"]`);
                if (activeM) scrollWheelToItem(minsCol, activeM, false);
            }
        }

        // 綁定點擊欄位開啟自訂彈窗
        if (voiceDateTrigger) {
            voiceDateTrigger.addEventListener('click', (e) => {
                e.stopPropagation();
                triggerVibration(false);
                const isOpen = voiceCalendarPopover.style.display === 'block';
                closeAllPickers();
                if (!isOpen) {
                    renderCustomCalendar();
                    voiceCalendarPopover.style.display = 'block';
                }
            });
        }

        if (voiceTimeTrigger) {
            voiceTimeTrigger.addEventListener('click', (e) => {
                e.stopPropagation();
                triggerVibration(false);
                const isOpen = voiceTimePopover.style.display === 'block';
                closeAllPickers();
                if (!isOpen) {
                    highlightTimePicker();
                    voiceTimePopover.style.display = 'block';
                }
            });
        }

        // 點擊 Modal 任意非 Popover 區域關閉彈窗
        if (voiceModal) {
            voiceModal.addEventListener('click', (e) => {
                if (!e.target.closest('.voice-picker-popover') &&
                    !e.target.closest('#voice-date-trigger') &&
                    !e.target.closest('#voice-time-trigger')) {
                    closeAllPickers();
                }
            });
        }

        if (voiceCatChips) {
            voiceCatChips.forEach(chip => {
                attachSmartTap(chip, () => {
                    triggerVibration(false);
                    voiceCatChips.forEach(c => c.classList.remove('active'));
                    chip.classList.add('active');
                    selectedVoiceCategory = chip.dataset.cat || 'other';
                });
            });
        }

        if (voiceBtn) {
            const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
            let recognition = null;
            let isRecognizing = false;
            let activeAudioStream = null;
            let lastRecognizedText = '';

            function closeVoiceModal() {
                isRecognizing = false;
                lastRecognizedText = '';
                customVoiceTimestamp = null;
                customVoiceDateLabel = '';
                closeAllPickers();
                if (voiceRawText) voiceRawText.textContent = I18N[currentLang]?.voiceListeningHint || "...";
                if (voiceModal) voiceModal.classList.remove('show');
                if (voiceBtn) voiceBtn.classList.remove('is-listening');
                if (activeAudioStream) {
                    activeAudioStream.getTracks().forEach(t => t.stop());
                    activeAudioStream = null;
                }
                if (recognition) {
                    try { recognition.abort(); } catch(e) {}
                }
            }

            if (voiceCancelBtn) {
                attachSmartTap(voiceCancelBtn, () => {
                    triggerVibration(false);
                    closeVoiceModal();
                });
            }

            if (voiceConfirmBtn) {
                attachSmartTap(voiceConfirmBtn, () => {
                    triggerVibration(false);
                    const itemVal = voiceInputItem ? voiceInputItem.value.trim() : '';
                    const amtVal = voiceInputAmount ? parseFloat(voiceInputAmount.value) : NaN;

                    if (!itemVal && (isNaN(amtVal) || amtVal <= 0)) {
                        showToastMsg((I18N[currentLang] && I18N[currentLang].voiceEmptyError) || "⚠️ 請輸入或語音說明品名與金額");
                        return;
                    }

                    const finalItem = itemVal || '語音速記';
                    const finalAmt = isNaN(amtVal) ? 0 : amtVal;
                    const voiceCurr = document.getElementById('voice-currency-tag')?.textContent?.trim() || currentFrom;
                    let finalTimestamp = customVoiceTimestamp;
                    const dateVal = voiceInputDate ? voiceInputDate.value : '';
                    const timeVal = voiceInputTime ? voiceInputTime.value : '';
                    if (dateVal) {
                        const parsedManual = new Date(`${dateVal}T${timeVal || '12:00'}`);
                        if (!isNaN(parsedManual.getTime())) {
                            finalTimestamp = parsedManual.toISOString();
                        }
                    }
                    if (!finalTimestamp) finalTimestamp = new Date().toISOString();

                    // 直接寫入歷史紀錄
                    calcHistory.unshift({
                        formula: finalItem,
                        result: finalAmt.toString(),
                        category: selectedVoiceCategory,
                        timestamp: finalTimestamp,
                        addedAt: new Date().toISOString(),
                        currencyFrom: voiceCurr,
                        currencyTo: currentTo,
                        convertedResult: parseFloat(convertHistoryAmount(finalAmt, voiceCurr, currentTo).toFixed(decimals + 2)),
                        isTaxExcluded: isTaxExcluded,
                        taxRate: customTaxRates[voiceCurr] || 0
                    });
                    trimHistory(500);
                    saveHistoryStorage();
                    if (typeof updateHistoryButtonUI === 'function') updateHistoryButtonUI();
                    if (typeof renderHistory === 'function') renderHistory();

                    const catLabel = selectedVoiceCategory === 'food' ? '食' : (selectedVoiceCategory === 'shopping' ? '購物' : (selectedVoiceCategory === 'transport' ? '行' : '其他'));
                    const timeHint = customVoiceDateLabel ? ` (${customVoiceDateLabel})` : '';
                    showToastMsg(`已記帳：${finalItem} · ${catLabel} $${finalAmt}${timeHint}`);
                    closeVoiceModal();
                });
            }

            function startVoiceRecognition() {
                if (!SpeechRecognition) {
                    triggerVibration(true);
                    showToastMsg("⚠️ 您的瀏覽器不支援本機語音辨識（請使用 Chrome 或 Edge）");
                    return;
                }

                try {
                    if (recognition) {
                        try { recognition.abort(); } catch(e) {}
                    }
                    recognition = new SpeechRecognition();
                    recognition.lang = currentLang === 'zh' ? 'zh-TW' : 'en-US';
                    recognition.continuous = true;
                    recognition.interimResults = true;

                    recognition.onstart = () => {
                        isRecognizing = true;
                        lastRecognizedText = '';
                        triggerVibration(false);
                        voiceBtn.classList.add('is-listening');
                        if (voiceInputItem) voiceInputItem.value = '';
                        if (voiceInputAmount) voiceInputAmount.value = '';
                        if (voiceRawText) voiceRawText.textContent = I18N[currentLang]?.voiceListeningEmpty || "🎙️ Listening...";
                        setVoiceModalTime(new Date().toISOString(), I18N[currentLang]?.voiceTimeToday || 'Today');
                        if (voiceHint) voiceHint.textContent = I18N[currentLang].voiceListeningHint || "🎙️ 正在即時收音辨識中...";
                        
                        // 自動以 IP 定位為主、GPS 定位為輔動態更新金額後方之幣別標籤
                        const voiceCurrTag = document.getElementById('voice-currency-tag');
                        if (voiceCurrTag) {
                            voiceCurrTag.textContent = currentFrom || 'TWD';
                            fetchUnifiedLocationAndCurrency((meta) => {
                                if (meta && meta.currency) {
                                    voiceCurrTag.textContent = meta.currency;
                                }
                            });
                        }

                        if (voiceModal) voiceModal.classList.add('show');
                    };

                    recognition.onresult = (event) => {
                        let interimTranscript = '';
                        let finalTranscript = '';

                        for (let i = event.resultIndex; i < event.results.length; ++i) {
                            const trans = event.results[i][0].transcript;
                            if (event.results[i].isFinal) {
                                finalTranscript += trans;
                            } else {
                                interimTranscript += trans;
                            }
                        }

                        const currentText = (finalTranscript + ' ' + interimTranscript).trim();
                        if (currentText) {
                            lastRecognizedText = currentText;
                            if (voiceRawText) voiceRawText.textContent = currentText;

                            // 0. 本地先抽取「昨天/前天/大前天/今天/幾點」等時間資訊
                            const dateExtract = parseVoiceRelativeDateTime(currentText);
                            if (dateExtract && dateExtract.timestamp) {
                                customVoiceTimestamp = dateExtract.timestamp;
                                customVoiceDateLabel = dateExtract.dateDisplay || '';
                                setVoiceModalTime(customVoiceTimestamp, customVoiceDateLabel);
                            }

                            const parseSubjectText = dateExtract ? dateExtract.cleanText : currentText;
                            const isFinalEvent = event.results[event.results.length - 1].isFinal;

                            // 1. 先嘗試自然語言表達式解析（例如：便當50加跟號10000、35乘3咖啡）
                            const exprRes = parseVoiceExpression(parseSubjectText);
                            if (exprRes) {
                                if (voiceInputItem) voiceInputItem.value = exprRes.item;
                                if (voiceInputAmount) voiceInputAmount.value = exprRes.amount;

                                if (/午餐|晚餐|早餐|飲料|咖啡|便當|麵|飯|小吃|餐廳|宵夜|點心|水果|奶茶/.test(exprRes.item)) {
                                    selectedVoiceCategory = 'food';
                                } else if (/買|衣服|鞋|超市|超商|全家|7-11|藥妝|玩具|日用品|禮物/.test(exprRes.item)) {
                                    selectedVoiceCategory = 'shopping';
                                } else if (/車|捷運|公車|高鐵|計程車|Uber|加油|停車|機車|路邊/.test(exprRes.item)) {
                                    selectedVoiceCategory = 'transport';
                                }
                                if (voiceCatChips) {
                                    voiceCatChips.forEach(c => {
                                        c.classList.toggle('active', c.dataset.cat === selectedVoiceCategory);
                                    });
                                }
                                const timeStr = customVoiceDateLabel ? ` [${customVoiceDateLabel}]` : '';
                                if (voiceHint) voiceHint.textContent = `✨ 智慧算式解析${timeStr}：${exprRes.item} $${exprRes.amount} (${exprRes.expr})`;
                                return;
                            }

                            // 3. 基礎數字提取
                            const matchNum = parseSubjectText.match(/(\d+(?:\.\d+)?)/);
                            if (matchNum) {
                                const amt = parseFloat(matchNum[1]);
                                let itemName = parseSubjectText.replace(matchNum[1], '').replace(/元|塊錢|塊/g, '').trim();
                                // 清理品名末端或前端常黏連的贅動詞（例如：晚餐「吃」、咖啡「喝」、高鐵「坐/搭」）
                                itemName = itemName.replace(/^(?:買了|買個|買|吃了|吃個|吃|喝了|喝|花了|花|開了|開|叫了|叫|點了|點|搭了|搭|坐了|坐)\s*/, '');
                                itemName = itemName.replace(/\s*(?:買了|買個|買|吃了|吃個|吃|喝了|喝|花了|花|開了|開|叫了|叫|點了|點|搭了|搭|坐了|坐)$/, '');
                                itemName = itemName.trim() || '語音速記';

                                if (voiceInputItem) voiceInputItem.value = itemName;
                                if (voiceInputAmount) voiceInputAmount.value = amt;

                                // 推論分類
                                if (/午餐|晚餐|早餐|飲料|咖啡|便當|麵|飯|小吃|餐廳|宵夜|點心|水果|奶茶/.test(itemName)) {
                                    selectedVoiceCategory = 'food';
                                } else if (/買|衣服|鞋|超市|超商|全家|7-11|藥妝|玩具|日用品|禮物/.test(itemName)) {
                                    selectedVoiceCategory = 'shopping';
                                } else if (/車|捷運|公車|高鐵|計程車|Uber|加油|停車|機車|路邊/.test(itemName)) {
                                    selectedVoiceCategory = 'transport';
                                }
                                if (voiceCatChips) {
                                    voiceCatChips.forEach(c => {
                                        c.classList.toggle('active', c.dataset.cat === selectedVoiceCategory);
                                    });
                                }

                                const timeStr = customVoiceDateLabel ? ` [${customVoiceDateLabel}]` : '';
                                if (voiceHint) voiceHint.textContent = `✨ 已自動辨識帶入${timeStr}，可點擊上方輸入框修改`;
                            } else {
                                if (voiceInputItem) voiceInputItem.value = parseSubjectText;
                                if (voiceHint) voiceHint.textContent = `🗣️ 語音辨識中：${currentText}`;

                                // 若本地未成功提取數字，且為最終識別 (isFinal)，調用 Gemini API 智能中英台語解析
                                if (isFinalEvent && (currentText.length >= 2)) {
                                    if (voiceHint) voiceHint.textContent = `🤖 AI 正在智能解析中英/台語語意...`;
                                    parseVoiceWithGeminiApi(currentText).then(aiRes => {
                                        if (aiRes && aiRes.amount) {
                                            if (voiceInputItem) voiceInputItem.value = aiRes.item || parseSubjectText;
                                            if (voiceInputAmount) voiceInputAmount.value = aiRes.amount;
                                            if (aiRes.category) {
                                                selectedVoiceCategory = aiRes.category;
                                                if (voiceCatChips) {
                                                    voiceCatChips.forEach(c => {
                                                        c.classList.toggle('active', c.dataset.cat === selectedVoiceCategory);
                                                    });
                                                }
                                            }
                                            if (aiRes.date) {
                                                customVoiceTimestamp = parseInvoiceDateToISO(aiRes.date);
                                                customVoiceDateLabel = aiRes.date.slice(0, 10);
                                                setVoiceModalTime(customVoiceTimestamp, customVoiceDateLabel);
                                            }
                                            const timeStr = customVoiceDateLabel ? ` [${customVoiceDateLabel}]` : '';
                                            if (voiceHint) voiceHint.textContent = `✨ AI 智能解析完成${timeStr}：${aiRes.item} $${aiRes.amount}`;
                                        }
                                    }).catch(e => console.warn(e));
                                }
                            }
                        }
                    };

                    recognition.onerror = (event) => {
                        console.warn('Speech recognition error:', event.error);
                        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
                            triggerVibration(true);
                            if (voiceHint) voiceHint.textContent = "⚠️ 請在瀏覽器允許「麥克風」權限";
                            showToastMsg("⚠️ 請允許瀏覽器存取麥克風權限");
                        } else if (event.error === 'no-speech') {
                            if (voiceHint) voiceHint.textContent = "⚠️ 未聽見聲音，講完可直接於上方輸入框點擊修改";
                        } else if (event.error === 'network') {
                            if (voiceHint) voiceHint.textContent = "⚠️ 語音連線超時，講完可直接於上方輸入框點擊修改";
                        }
                    };

                    recognition.onend = () => {
                        isRecognizing = false;
                        voiceBtn.classList.remove('is-listening');
                        if (lastRecognizedText && voiceModal && voiceModal.classList.contains('show')) {
                            const currentValAmt = voiceInputAmount ? parseFloat(voiceInputAmount.value) : NaN;
                            // 若結束時金額尚未解析出，且有字串，主動觸發 Gemini API 協助填入（不自動入帳或關窗，等待使用者確認）
                            if (isNaN(currentValAmt) || currentValAmt <= 0) {
                                parseVoiceWithGeminiApi(lastRecognizedText).then(aiRes => {
                                    if (aiRes && aiRes.amount) {
                                        if (voiceInputItem) voiceInputItem.value = aiRes.item || lastRecognizedText;
                                        if (voiceInputAmount) voiceInputAmount.value = aiRes.amount;
                                        if (aiRes.category) {
                                            selectedVoiceCategory = aiRes.category;
                                            if (voiceCatChips) {
                                                voiceCatChips.forEach(c => {
                                                    c.classList.toggle('active', c.dataset.cat === selectedVoiceCategory);
                                                });
                                            }
                                        }
                                        if (aiRes.date) {
                                            customVoiceTimestamp = parseInvoiceDateToISO(aiRes.date);
                                            customVoiceDateLabel = aiRes.date.slice(0, 10);
                                            setVoiceModalTime(customVoiceTimestamp, customVoiceDateLabel);
                                        }
                                        const timeStr = customVoiceDateLabel ? ` [${customVoiceDateLabel}]` : '';
                                        if (voiceHint) voiceHint.textContent = `✨ AI 智能解析完成${timeStr}：${aiRes.item} $${aiRes.amount}`;
                                    }
                                });
                            } else if (voiceHint) {
                                voiceHint.textContent = (I18N[currentLang] && I18N[currentLang].voiceReadyHint) || "✨ 辨識完成，可點擊上方欄位微調後按「確認記帳」";
                            }
                        }
                    };

                    recognition.start();
                } catch(err) {
                    console.error('Speech Recognition start failed:', err);
                    showToastMsg("⚠️ 語音辨識啟動失敗，請重新點擊");
                }
            }

            attachSmartTap(voiceBtn, () => {
                if (voiceModal && voiceModal.classList.contains('show')) {
                    closeVoiceModal();
                } else {
                    // 先請求麥克風權限（針對電腦版 Chrome 防堵權限阻擋）
                    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
                        navigator.mediaDevices.getUserMedia({ audio: true }).then(stream => {
                            // 取得權限後立即關閉臨時串流，並開啟 SpeechRecognition
                            stream.getTracks().forEach(t => t.stop());
                            startVoiceRecognition();
                        }).catch(err => {
                            console.warn('Microphone permission denied:', err);
                            triggerVibration(true);
                            showToastMsg("⚠️ 請在網址列左側鎖頭開啟「麥克風」權限");
                        });
                    } else {
                        startVoiceRecognition();
                    }
                }
            });
        }

        // ==========================================
        // 預載入啟動動畫 (Splash Screen) 控制邏輯
        // ==========================================
        const splashContainer = document.getElementById('splash-screen-container');
        if (splashContainer) {
            let splashContent = document.getElementById('splash-screen');

            const setupSplashDismiss = (splashEl) => {
                let splashDismissed = false;
                const dismissSplash = () => {
                    if (splashDismissed) return;
                    splashDismissed = true;
                    splashEl.classList.add('fade-out');
                    setTimeout(() => {
                        if (splashContainer && splashContainer.parentNode) {
                            splashContainer.remove();
                        }
                    }, 600);
                };

                // 讀取最外層 data-duration 毫秒數，預設安全上限 3100ms
                const customDuration = parseInt(splashEl.getAttribute('data-duration'), 10);
                const durationMs = (!isNaN(customDuration) && customDuration > 0) ? customDuration : 3100;
                const splashTimer = setTimeout(dismissSplash, durationMs);

                // 若頁面資源預載入已完成 (onload / readyState complete)，直接淡出進入，不浪費時間跑完無謂動畫
                if (document.readyState === 'complete') {
                    dismissSplash();
                } else {
                    window.addEventListener('load', dismissSplash, { once: true });
                }

                // 點擊任意位置可直接跳過動畫
                splashEl.addEventListener('click', () => {
                    clearTimeout(splashTimer);
                    dismissSplash();
                });
            };

            if (splashContent) {
                setupSplashDismiss(splashContent);
            }
        }

        // ==========================================
        // 情境模組整合 (Mode Integration & Travel Split ÷N)
        // ==========================================
        window.bCalcBridge = {
            getCurrentLang: () => currentLang,
            triggerVibration: (isStrong) => triggerVibration(isStrong),
            showToastMsg: (msg) => showToastMsg(msg)
        };

        function openTravelSplitPopover() {
            const backdrop = document.getElementById('travel-split-backdrop');
            const input = document.getElementById('travel-split-input');
            if (!backdrop) return;
            if (input) input.value = '';
            backdrop.classList.add('show');
        }
        window.openTravelSplitPopover = openTravelSplitPopover;

        function closeTravelSplitPopover() {
            const backdrop = document.getElementById('travel-split-backdrop');
            if (backdrop) backdrop.classList.remove('show');
        }

        function applyTravelSplit(n) {
            const people = parseInt(n, 10);
            if (!people || people < 1) return;
            closeTravelSplitPopover();
            try {
                const val = safeEvaluate(autoCloseParentheses(currentInput));
                if (math.isBigNumber(val) && val.isFinite()) {
                    const perPerson = math.divide(val, people);
                    const origFormatted = formatNumber(val);
                    currentInput = resultToInputString(perPerson);
                    isEvaluated = true;
                    cursorPos = null;
                    if (DOM.formulaScreen) {
                        DOM.formulaScreen.textContent = `${origFormatted} ÷ ${people} =`;
                    }
                    updateDisplay('append');
                    const tpl = (I18N[currentLang] && I18N[currentLang].travelSplitApplied) || '÷{n} per person';
                    showToastMsg(`👥 ${tpl.replace('{n}', people)}`);
                }
            } catch (e) {}
        }

        const splitBackdrop = document.getElementById('travel-split-backdrop');
        if (splitBackdrop) {
            splitBackdrop.addEventListener('click', (e) => {
                if (e.target === splitBackdrop) closeTravelSplitPopover();
            });
            splitBackdrop.querySelectorAll('.travel-split-chip[data-n]').forEach((chip) => {
                chip.addEventListener('click', () => {
                    triggerVibration();
                    applyTravelSplit(chip.dataset.n);
                });
            });
            document.getElementById('btn-travel-split-apply')?.addEventListener('click', () => {
                const input = document.getElementById('travel-split-input');
                if (input && input.value) {
                    triggerVibration();
                    applyTravelSplit(input.value);
                }
            });
            document.getElementById('travel-split-input')?.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    triggerVibration();
                    applyTravelSplit(e.target.value);
                }
            });
        }

        function switchSnapshotForMode(mode) {
            const snapMap = { general: 'biz', travel: 'travel', research: 'math' };
            const snapKey = snapMap[mode] || 'biz';
            const orientation = isLandscapeMode() ? 'landscape' : 'portrait';
            const SNAP_KEY = 'bCalc_keyboard_snapshots';
            const DEFAULT_SNAPS = {
                biz: {
                    grid: '4x5',
                    layout: ['clear', 'backspace', 'percent', 'divide', 'num_7', 'num_8', 'num_9', 'multiply', 'num_4', 'num_5', 'num_6', 'subtract', 'num_1', 'num_2', 'num_3', 'add', 'tax_plus', 'num_0', 'dot', 'equal']
                },
                travel: {
                    grid: '4x5',
                    layout: ['clear', 'backspace', 'percent', 'divide', 'num_7', 'num_8', 'num_9', 'multiply', 'num_4', 'num_5', 'num_6', 'subtract', 'num_1', 'num_2', 'num_3', 'add', 'paren', 'num_0', 'dot', 'equal']
                },
                math: {
                    grid: '5x8',
                    layout: [...PRESET_DEFAULT_LAYOUTS['5x8']]
                }
            };
            try {
                const snapshots = JSON.parse(localStorage.getItem(SNAP_KEY)) || {};
                if (!snapshots[orientation]) snapshots[orientation] = {};
                const currentSnap = snapshots[orientation].activeSnapshot || 'biz';
                if (currentSnap !== snapKey) {
                    autoSaveSnapshot(orientation);
                    const updatedSnapshots = JSON.parse(localStorage.getItem(SNAP_KEY)) || {};
                    if (!updatedSnapshots[orientation]) updatedSnapshots[orientation] = {};
                    let targetConfig = updatedSnapshots[orientation][snapKey];
                    if (!targetConfig || !targetConfig.grid || !Array.isArray(targetConfig.layout)) {
                        targetConfig = DEFAULT_SNAPS[snapKey] || DEFAULT_SNAPS.biz;
                    }
                    updatedSnapshots[orientation].activeSnapshot = snapKey;
                    updatedSnapshots[orientation][snapKey] = {
                        grid: targetConfig.grid,
                        layout: [...targetConfig.layout]
                    };
                    localStorage.setItem(SNAP_KEY, JSON.stringify(updatedSnapshots));

                    currentKeyboardGrid = targetConfig.grid;
                    currentKeyboardLayout = [...targetConfig.layout];
                    const gridKey = (orientation === 'landscape') ? KEY_KEYBOARD_GRID_LANDSCAPE : KEY_KEYBOARD_GRID;
                    const layoutKey = (orientation === 'landscape') ? KEY_KEYBOARD_LAYOUT_LANDSCAPE : KEY_KEYBOARD_LAYOUT;
                    localStorage.setItem(gridKey, currentKeyboardGrid);
                    localStorage.setItem(layoutKey, JSON.stringify(currentKeyboardLayout));

                    activeEditOrientation = orientation;
                    if (typeof updateGridCols === 'function') updateGridCols();
                    if (typeof renderCustomKeyboard === 'function') renderCustomKeyboard();
                    document.querySelectorAll('.snapshot-chip[data-snapshot]').forEach(c => {
                        c.classList.toggle('active', c.dataset.snapshot === snapKey);
                    });
                }
            } catch (e) {
                console.warn('switchSnapshotForMode error:', e);
            }
        }
        window.switchSnapshotForMode = switchSnapshotForMode;

        function syncUIForMode(mode, isInit = false) {
            switchSnapshotForMode(mode);
            if (mode === 'travel') {
                if (currentFrom === currentTo) {
                    if (currentTo === 'TWD') {
                        selectCurrency('from', 'JPY', flags['JPY']);
                    } else {
                        selectCurrency('to', 'TWD', flags['TWD']);
                    }
                }
                setCapsuleCollapsed(window.innerWidth <= 520, { animate: !isInit });
                requestAnimationFrame(() => fitCurrencyLabels());
            }
            renderMainKeyboard();
            if (mode === 'research' && window.GraphCalc && typeof window.GraphCalc.resize === 'function') {
                requestAnimationFrame(() => window.GraphCalc.resize());
            }
        }

        window.addEventListener('bCalc:modeChanged', (e) => {
            const mode = e.detail?.mode || 'general';
            syncUIForMode(mode, !!e.detail?.isInit);
        });

        // Apply initial mode on startup
        if (window.ModeManager && typeof window.ModeManager.getMode === 'function') {
            syncUIForMode(window.ModeManager.getMode(), true);
        }

    }); // DOMContentLoaded
