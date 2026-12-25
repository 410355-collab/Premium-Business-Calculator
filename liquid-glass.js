/* ==========================================================================
   liquid-glass.js — Authentic iOS 26 Liquid Glass Optical & Physics Engine
   Clean single-pass Rounded-Rect SDF + Convex Squircle Snell's Law inward
   refraction (kube.io) + Display-P3-safe Grey/Alpha PNG encoding & TILT_GATE
   (nordify/css-liquid-glass) + saturated diagonal rim specular + viscous
   fluid pointer ripple (liquidGL).
   ========================================================================== */
(function () {
    'use strict';

    const SVG_NS = 'http://www.w3.org/2000/svg';
    const UNPACK_MATRIX = '1 0 0 0 0  0 0 0 2 -1  0 0 0 0 0  0 0 0 0 1';
    const TARGET_PROFILES = [
        { selector: '#mode-popover', bevel: 14, thickness: 26, maxCap: 12, scale: 26, coreBlur: 1.15, saturate: 170, brightness: 0.94, contrast: 1.02, lensMag: 0.024, specular: 0.36, specSat: 3.6, fluid: true, fluidStrength: 0.48, fluidRadius: 0.36, fluidViscosity: 0.65 },
        { selector: '#mode-switcher-pill', bevel: 10, thickness: 18, maxCap: 8.5, scale: 20, coreBlur: 0.7, saturate: 165, brightness: 1.0, contrast: 1.02, lensMag: 0.02, specular: 0.34, specSat: 3.4, fluid: true, fluidStrength: 0.40, fluidRadius: 0.42, fluidViscosity: 0.65 },
        { selector: '.graph-settings-panel', bevel: 8, thickness: 12, maxCap: 5, scale: 10, coreBlur: 4.5, saturate: 160, brightness: 0.96, contrast: 1.02, lensMag: 0.006, specular: 0.30, specSat: 3.0, fluid: true, fluidStrength: 0.18, fluidRadius: 0.36, fluidViscosity: 0.65 },
        { selector: '#travel-split-popover', bevel: 14, thickness: 26, maxCap: 12, scale: 26, coreBlur: 1.1, saturate: 170, brightness: 0.96, contrast: 1.02, lensMag: 0.022, specular: 0.34, specSat: 3.4, fluid: true, fluidStrength: 0.48, fluidRadius: 0.36, fluidViscosity: 0.65 },
        { selector: '#top-capsule', bevel: 10, thickness: 18, maxCap: 8.5, scale: 20, coreBlur: 0.85, saturate: 165, brightness: 1.0, contrast: 1.02, lensMag: 0.018, specular: 0.32, specSat: 3.2, fluid: true, fluidStrength: 0.38, fluidRadius: 0.38, fluidViscosity: 0.65 },
        { selector: '.graph-kb-slider', bevel: 10, thickness: 20, maxCap: 9.5, scale: 22, coreBlur: 0, saturate: 140, brightness: 1.04, contrast: 1.02, lensMag: 0.045, specular: 0.36, specSat: 3.0, fluid: false },
        { selector: '.selector-glider', bevel: 4, thickness: 6, maxCap: 2, scale: 2.5, coreBlur: 0, saturate: 145, brightness: 1.08, contrast: 1.02, lensMag: 0, specular: 0.34, specSat: 2.8, fluid: false },
        { selector: '.lg-switch-thumb', bevel: 4, thickness: 6, maxCap: 2, scale: 2.5, coreBlur: 0, saturate: 145, brightness: 1.08, contrast: 1.02, lensMag: 0, specular: 0.34, specSat: 2.8, fluid: false },
        { selector: '.lg-range-thumb', bevel: 4, thickness: 6, maxCap: 2, scale: 2.5, coreBlur: 0, saturate: 145, brightness: 1.08, contrast: 1.02, lensMag: 0, specular: 0.34, specSat: 2.8, fluid: false },
        { selector: '#hue-slider-handle', bevel: 4, thickness: 6, maxCap: 2, scale: 2.5, coreBlur: 0, saturate: 145, brightness: 1.08, contrast: 1.02, lensMag: 0, specular: 0.34, specSat: 2.8, fluid: false }
    ];

    const filterCache = new Map();
    const mapDataCache = new Map();
    const observedElements = new WeakSet();
    const pointerBoundElements = new WeakSet();
    const boundSwitches = new WeakSet();
    const boundSelectors = new WeakSet();
    const boundHueContainers = new WeakSet();
    let svgDefsEl = null;
    let resizeObserver = null;
    let filterSeq = 0;

    function clamp01(v) {
        return v < 0 ? 0 : (v > 1 ? 1 : v);
    }

    function clamp255(v) {
        return v < 0 ? 0 : (v > 255 ? 255 : Math.round(v));
    }

    function smoothstep(e0, e1, x) {
        if (e1 === e0) return x >= e1 ? 1 : 0;
        const t = clamp01((x - e0) / (e1 - e0));
        return t * t * (3 - 2 * t);
    }

    /* --------------------------------------------------------------------------
       Synchronous Grey+Alpha PNG Encoder (ported from nordify/css-liquid-glass)
       Bypassing RGB color channels prevents Display-P3 profile cross-leakage
       between R & G inside Chromium SVG backdrop filters.
       -------------------------------------------------------------------------- */
    const CRC_TABLE = (() => {
        const t = new Uint32Array(256);
        for (let n = 0; n < 256; n++) {
            let c = n;
            for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
            t[n] = c >>> 0;
        }
        return t;
    })();

    function crc32(bytes) {
        let c = ~0;
        for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8);
        return ~c >>> 0;
    }

    function pngChunk(type, data) {
        const out = new Uint8Array(12 + data.length);
        const view = new DataView(out.buffer);
        view.setUint32(0, data.length);
        for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
        out.set(data, 8);
        view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
        return out;
    }

    function encodeGreyAlphaPng(w, h, pixels) {
        const row = w * 2;
        const raw = new Uint8Array((row + 1) * h);
        for (let y = 0; y < h; y++) {
            raw.set(pixels.subarray(y * row, (y + 1) * row), y * (row + 1) + 1);
        }
        const len = raw.length;
        const blocks = Math.max(1, Math.ceil(len / 65535));
        const z = new Uint8Array(2 + blocks * 5 + len + 4);
        z.set([0x78, 0x01]);
        let at = 2;
        for (let k = 0; k < blocks; k++) {
            const part = raw.subarray(k * 65535, Math.min(len, (k + 1) * 65535));
            const n = part.length;
            z.set([k === blocks - 1 ? 1 : 0, n & 255, n >>> 8, ~n & 255, (~n >>> 8) & 255], at);
            z.set(part, at + 5);
            at += 5 + n;
        }
        let a = 1;
        let b = 0;
        for (let i = 0; i < len; i++) {
            a = (a + raw[i]) % 65521;
            b = (b + a) % 65521;
        }
        new DataView(z.buffer).setUint32(at, ((b << 16) | a) >>> 0);

        const ihdr = new Uint8Array(13);
        const hv = new DataView(ihdr.buffer);
        hv.setUint32(0, w);
        hv.setUint32(4, h);
        ihdr[8] = 8;
        ihdr[9] = 4; // Grey + Alpha

        let bin = '';
        const parts = [
            new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
            pngChunk('IHDR', ihdr),
            pngChunk('IDAT', z),
            pngChunk('IEND', new Uint8Array(0))
        ];
        for (let p = 0; p < parts.length; p++) {
            const part = parts[p];
            for (let i = 0; i < part.length; i++) bin += String.fromCharCode(part[i]);
        }
        return 'data:image/png;base64,' + btoa(bin);
    }

    function packedFieldPng(w, h, xArr, yArr) {
        const count = w * h;
        const px = new Uint8Array(count * 2);
        for (let k = 0; k < count; k++) {
            px[2 * k] = clamp255(xArr[k]);
            px[2 * k + 1] = clamp255(127.5 + yArr[k] * 0.5);
        }
        return encodeGreyAlphaPng(w, h, px);
    }

    /* --------------------------------------------------------------------------
       Snell's Law Convex Squircle Profile (ported from kube.io + nordify cap)
       x = 0 (outer rim) -> x = 1 (flat interior)
       -------------------------------------------------------------------------- */
    const snellLutCache = new Map();
    function getSquircleSnellLut(bevelWidth, glassThickness, maxCap, ior) {
        const key = `${bevelWidth.toFixed(1)}_${glassThickness.toFixed(1)}_${maxCap.toFixed(1)}_${ior}`;
        if (snellLutCache.has(key)) return snellLutCache.get(key);

        const SAMPLES = 128;
        const eta = 1 / ior;
        const lut = new Float32Array(SAMPLES);
        const squircle = (x) => {
            const c = Math.min(1, Math.max(0, x));
            const sq = Math.pow(1 - Math.pow(1 - c, 4), 0.25);
            const ci = Math.sqrt(Math.max(0, 1 - Math.pow(1 - c, 2)));
            return 0.65 * sq + 0.35 * ci;
        };

        for (let i = 0; i < SAMPLES; i++) {
            const x = i / (SAMPLES - 1);
            if (x >= 1) {
                lut[i] = 0;
                continue;
            }
            const y = squircle(x);
            const dx = x < 0.999 ? 0.001 : -0.001;
            const y2 = squircle(x + dx);
            const deriv = (y2 - y) / dx;
            const mag = Math.hypot(deriv, 1);
            const nx = -deriv / mag;
            const ny = -1 / mag;

            const dot = ny;
            const k = 1 - eta * eta * (1 - dot * dot);
            if (k < 0) {
                lut[i] = 0;
                continue;
            }
            const kSqrt = Math.sqrt(k);
            const rx = -(eta * dot + kSqrt) * nx;
            const ry = eta - (eta * dot + kSqrt) * ny;
            const remH = y * bevelWidth + glassThickness;
            const raw = Math.abs(rx * (remH / ry));
            // Smooth rational cap (nordify) keeps sharp rim lines crisp without stubs
            const ratio = raw / maxCap;
            lut[i] = (maxCap * ratio) / Math.pow(1 + Math.pow(ratio, 4), 0.25);
        }
        snellLutCache.set(key, lut);
        return lut;
    }

    function sampleSnellLut(lut, x) {
        const t = clamp01(x) * (lut.length - 1);
        const i0 = Math.floor(t);
        const i1 = Math.min(lut.length - 1, i0 + 1);
        const f = t - i0;
        return lut[i0] * (1 - f) + lut[i1] * f;
    }

    /**
     * Ported from liquidGL's `cornerNormal`: blends straight-edge normals smoothly
     * across diagonals and transitions seamlessly into radial corner normals.
     */
    function computeCornerNormal(px, py, qx, qy, r) {
        const sx = px < 0 ? -1 : (px > 0 ? 1 : 0);
        const sy = py < 0 ? -1 : (py > 0 ? 1 : 0);

        const tZone = Math.max(4, r * 0.35);
        const axisBlend = smoothstep(-tZone, tZone, qx - qy);
        let fbX = sx * axisBlend;
        let fbY = sy * (1 - axisBlend);
        const fbLen = Math.hypot(fbX, fbY) || 1;
        fbX /= fbLen;
        fbY /= fbLen;

        const mx = Math.max(qx, 0);
        const my = Math.max(qy, 0);
        const l = Math.hypot(mx, my);
        if (l <= 0.0001) {
            return [fbX, fbY];
        }
        const w = smoothstep(0, Math.max(r * 0.5, 1), Math.min(mx, my));
        if (w <= 0) {
            return [fbX, fbY];
        }
        const cx = sx * (mx / l);
        const cy = sy * (my / l);
        let nx = fbX * (1 - w) + cx * w;
        let ny = fbY * (1 - w) + cy * w;
        const nLen = Math.hypot(nx, ny) || 1;
        return [nx / nLen, ny / nLen];
    }

    function isChromiumBackdropSvgSupported() {
        if (typeof window === 'undefined' || !window.CSS || typeof CSS.supports !== 'function') return false;
        const hasBackdrop = CSS.supports('backdrop-filter', 'blur(1px)') || CSS.supports('-webkit-backdrop-filter', 'blur(1px)');
        if (!hasBackdrop) return false;
        const ua = navigator.userAgent || '';
        return /Chrome\/|Chromium\/|Edg\/|OPR\/|Brave\//i.test(ua) && !/Firefox\//i.test(ua);
    }

    const supportsSvgBackdrop = isChromiumBackdropSvgSupported();

    function ensureSvgDefs() {
        if (svgDefsEl && document.body && document.body.contains(svgDefsEl.parentNode)) {
            return svgDefsEl;
        }
        if (!document.body) return null;
        let svg = document.getElementById('lg-svg-defs');
        if (!svg) {
            svg = document.createElementNS(SVG_NS, 'svg');
            svg.setAttribute('id', 'lg-svg-defs');
            svg.setAttribute('aria-hidden', 'true');
            svg.style.position = 'fixed';
            svg.style.width = '0';
            svg.style.height = '0';
            svg.style.pointerEvents = 'none';
            svg.style.opacity = '0';
            const defs = document.createElementNS(SVG_NS, 'defs');
            svg.appendChild(defs);
            document.body.appendChild(svg);
        }
        svgDefsEl = svg.querySelector('defs') || svg.appendChild(document.createElementNS(SVG_NS, 'defs'));
        return svgDefsEl;
    }

    /**
     * Generates P3-safe Grey+Alpha displacement field (Convex Squircle Snell's Law
     * inward refraction + nordify TILT_GATE) AND diagonal-lit Specular Rim mask.
     */
    function generateBevelMapData(width, height, radius, bevelWidth, glassThickness, maxCap, dispScale, lensMag, oob) {
        const W = Math.max(16, Math.round(width / 2) * 2);
        const H = Math.max(16, Math.round(height / 2) * 2);
        const maxDim = Math.max(W, H);
        const sampleScale = Math.min(1, 320 / maxDim);
        const cW = Math.max(16, Math.round(W * sampleScale));
        const cH = Math.max(16, Math.round(H * sampleScale));

        const fluidScale = Math.min(1, 150 / maxDim);
        const fW = Math.max(16, Math.round(W * fluidScale));
        const fH = Math.max(16, Math.round(H * fluidScale));

        const halfW = W * 0.5;
        const halfH = H * 0.5;
        const r = Math.max(0, Math.min(radius, halfW, halfH));
        const bevel = Math.max(4, Math.min(bevelWidth, Math.min(W, H) * 0.45));
        const maxDispPx = Math.max(1, dispScale * 0.5);
        const bx = Math.max(0, halfW - r);
        const by = Math.max(0, halfH - r);
        const mag = Number(lensMag) || 0;
        const domeSpanX = mag * Math.min(halfW, 56);
        const domeSpanY = mag * Math.min(halfH, 56);
        const snellLut = getSquircleSnellLut(bevel, glassThickness || 14, maxCap || 5.5, 1.5);
        const capVal = Math.max(0.5, maxCap || 5.5);

        const oL = oob ? oob.left : 1;
        const oR = oob ? oob.right : 1;
        const oT = oob ? oob.top : 1;
        const oB = oob ? oob.bottom : 1;

        // Dual-diagonal specular vector: top-left (315 deg) <-> bottom-right (135 deg)
        const specVecX = Math.cos(Math.PI / 4);
        const specVecY = Math.sin(Math.PI / 4);
        const specRimMax = 1.8;

        function evalPixel(px, py) {
            const ax = Math.abs(px);
            const ay = Math.abs(py);
            const qx = ax - bx;
            const qy = ay - by;
            const d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;

            if (d > 0) {
                return [0, 0, 0, d];
            }

            const inwardDist = -d;
            const ux = px / halfW;
            const uy = py / halfH;
            const centreBlend = smoothstep(0.10, 0.42, Math.hypot(ux, uy));
            const domePxX = -ux * domeSpanX * (0.35 + 0.65 * centreBlend);
            const domePxY = -uy * domeSpanY * (0.35 + 0.65 * centreBlend);

            let totalPxX = domePxX;
            let totalPxY = domePxY;
            let specAlpha = 0;

            if (d > -bevel) {
                const xNorm = inwardDist / bevel; // 0 at outer edge -> 1 at inner end
                const inwardPullPx = sampleSnellLut(snellLut, xNorm);
                const [nx, ny] = computeCornerNormal(px, py, qx, qy, r);

                // nordify TILT_GATE [0.2, 0.6]: cross-axis bend only turns on inside outer rim
                const tiltGate = smoothstep(0.20, 0.60, inwardPullPx / capVal);
                const tanPull = 0.28 * inwardPullPx * tiltGate;

                // -nx * inwardPullPx points strictly INWARDS toward the glass interior
                const fadeEdge = 1 - xNorm;
                totalPxX = domePxX * (1 - 0.5 * fadeEdge) - nx * inwardPullPx - ux * tanPull * Math.abs(ny);
                totalPxY = domePxY * (1 - 0.5 * fadeEdge) - ny * inwardPullPx - uy * tanPull * Math.abs(nx);

                if (inwardDist <= specRimMax) {
                    // Peaks at top-left (-0.707, -0.707) and bottom-right (+0.707, +0.707)
                    const dot = Math.abs(nx * specVecX + ny * specVecY);
                    const weight = Math.pow(dot, 2.4);
                    // Variable thickness: ~1.8px at top-left/bottom-right, tapering to ~0.25px on unlit sides
                    const localRimW = 0.25 + 1.55 * weight;
                    if (inwardDist <= localRimW) {
                        const uSpec = clamp01(inwardDist / localRimW);
                        const bell = Math.sin(Math.PI * uSpec);
                        specAlpha = clamp255(bell * (0.04 + 0.96 * weight) * 255);
                    }
                }
            }

            // OOB smooth attenuation if panel touches viewport boundary
            if (oL < 1 && px < -halfW + bevel && totalPxX < 0) {
                totalPxX *= 1 - smoothstep(0, bevel, px + halfW) * (1 - oL);
            }
            if (oR < 1 && px > halfW - bevel && totalPxX > 0) {
                totalPxX *= 1 - smoothstep(0, bevel, halfW - px) * (1 - oR);
            }
            if (oT < 1 && py < -halfH + bevel && totalPxY < 0) {
                totalPxY *= 1 - smoothstep(0, bevel, py + halfH) * (1 - oT);
            }
            if (oB < 1 && py > halfH - bevel && totalPxY > 0) {
                totalPxY *= 1 - smoothstep(0, bevel, halfH - py) * (1 - oB);
            }

            totalPxX = Math.max(-halfW + 0.75 - px, Math.min(halfW - 0.75 - px, totalPxX));
            totalPxY = Math.max(-halfH + 0.75 - py, Math.min(halfH - 0.75 - py, totalPxY));

            return [totalPxX, totalPxY, specAlpha, d];
        }

        const cCount = cW * cH;
        const xBytes = new Uint8Array(cCount);
        const yBytes = new Uint8Array(cCount);
        const specPixels = new Uint8Array(cCount * 2);

        for (let y = 0; y < cH; y++) {
            const py = ((y + 0.5) / cH) * H - halfH;
            for (let x = 0; x < cW; x++) {
                const i = y * cW + x;
                const px = ((x + 0.5) / cW) * W - halfW;
                const [totalPxX, totalPxY, specAlpha] = evalPixel(px, py);
                const dx = Math.max(-1, Math.min(1, totalPxX / maxDispPx));
                const dy = Math.max(-1, Math.min(1, totalPxY / maxDispPx));
                xBytes[i] = clamp255(127.5 + dx * 127.5);
                yBytes[i] = clamp255(127.5 + dy * 127.5);
                specPixels[2 * i] = 255;
                specPixels[2 * i + 1] = specAlpha;
            }
        }

        const dataUrl = packedFieldPng(cW, cH, xBytes, yBytes);
        const specUrl = encodeGreyAlphaPng(cW, cH, specPixels);

        // Compact precomputed buffers for 60fps P3-safe fluid pointer ripple
        const fCount = fW * fH;
        const fluidBasePxX = new Float32Array(fCount);
        const fluidBasePxY = new Float32Array(fCount);
        const fluidPxX = new Float32Array(fCount);
        const fluidPxY = new Float32Array(fCount);
        const fluidFade = new Float32Array(fCount);

        for (let y = 0; y < fH; y++) {
            const py = ((y + 0.5) / fH) * H - halfH;
            for (let x = 0; x < fW; x++) {
                const i = y * fW + x;
                const px = ((x + 0.5) / fW) * W - halfW;
                const [totalPxX, totalPxY, , d] = evalPixel(px, py);
                fluidPxX[i] = px;
                fluidPxY[i] = py;
                fluidBasePxX[i] = totalPxX;
                fluidBasePxY[i] = totalPxY;
                fluidFade[i] = d >= -2 ? 0 : smoothstep(2, 10, -d);
            }
        }

        return {
            dataUrl,
            specUrl,
            W,
            H,
            maxDispPx,
            fluidW: fW,
            fluidH: fH,
            fluidBasePxX,
            fluidBasePxY,
            fluidPxX,
            fluidPxY,
            fluidFade
        };
    }

    function createSvgEl(tag, attrs) {
        const node = document.createElementNS(SVG_NS, tag);
        for (const [k, v] of Object.entries(attrs)) {
            node.setAttribute(k, String(v));
        }
        return node;
    }

    function buildFilterElement(filterId, W, H, dataUrl, specUrl, cb, effScale, specOpacity, specSat) {
        const filter = createSvgEl('filter', {
            id: filterId,
            filterUnits: 'userSpaceOnUse',
            primitiveUnits: 'userSpaceOnUse',
            x: 0,
            y: 0,
            width: W,
            height: H,
            'color-interpolation-filters': 'sRGB'
        });

        // P3-safe Grey+Alpha field -> unpack into R (X) and G (Y)
        const feImage = createSvgEl('feImage', {
            x: 0,
            y: 0,
            width: W,
            height: H,
            preserveAspectRatio: 'none',
            href: dataUrl,
            result: 'packedField'
        });
        filter.appendChild(feImage);

        filter.appendChild(createSvgEl('feColorMatrix', {
            in: 'packedField',
            type: 'matrix',
            values: UNPACK_MATRIX,
            result: 'bevelMap'
        }));

        let srcForDisp = 'SourceGraphic';
        if (cb > 0) {
            filter.appendChild(createSvgEl('feGaussianBlur', {
                in: 'SourceGraphic',
                stdDeviation: cb.toFixed(2),
                edgeMode: 'duplicate',
                result: 'softBg'
            }));
            srcForDisp = 'softBg';
        }
        filter.appendChild(createSvgEl('feDisplacementMap', {
            in: srcForDisp,
            in2: 'bevelMap',
            scale: effScale.toFixed(1),
            xChannelSelector: 'R',
            yChannelSelector: 'G',
            result: 'displaced'
        }));

        // Ported from kube.io: saturated rim glow + crisp diagonal white specular
        if (specOpacity > 0 && specUrl) {
            filter.appendChild(createSvgEl('feColorMatrix', {
                in: 'displaced',
                type: 'saturate',
                values: String(specSat || 2.8),
                result: 'displacedSat'
            }));
            filter.appendChild(createSvgEl('feImage', {
                x: 0,
                y: 0,
                width: W,
                height: H,
                preserveAspectRatio: 'none',
                href: specUrl,
                result: 'specularLayer'
            }));
            filter.appendChild(createSvgEl('feComposite', {
                in: 'displacedSat',
                in2: 'specularLayer',
                operator: 'in',
                result: 'specularSat'
            }));
            const transfer = createSvgEl('feComponentTransfer', {
                in: 'specularLayer',
                result: 'specularFaded'
            });
            transfer.appendChild(createSvgEl('feFuncA', {
                type: 'linear',
                slope: specOpacity.toFixed(2)
            }));
            filter.appendChild(transfer);
            filter.appendChild(createSvgEl('feBlend', {
                in: 'specularSat',
                in2: 'displaced',
                mode: 'normal',
                result: 'withSat'
            }));
            filter.appendChild(createSvgEl('feBlend', {
                in: 'specularFaded',
                in2: 'withSat',
                mode: 'normal',
                result: 'out'
            }));
        }

        return { filterId, filter, feImage };
    }

    function getOrCreateFilter(W, H, r, bevel, thickness, maxCap, dispScale, coreBlur, lensMag, specularStrength, specSat, oob) {
        const cb = Number(coreBlur) || 0;
        const mag = Number(lensMag) || 0;
        const spec = Number(specularStrength) || 0;
        const sat = Number(specSat) || 2.8;
        const thk = Number(thickness) || 14;
        const cap = Number(maxCap) || 5.5;
        const effScale = Math.max(dispScale, Math.ceil(cap * 2.2));
        const oobKey = oob ? `${oob.left.toFixed(2)}_${oob.right.toFixed(2)}_${oob.top.toFixed(2)}_${oob.bottom.toFixed(2)}` : '1_1_1_1';
        const mapKey = `${W}x${H}_r${Math.round(r)}_b${Math.round(bevel)}_t${Math.round(thk)}_c${cap.toFixed(1)}_s${effScale}_m${mag.toFixed(3)}_oob${oobKey}`;
        const key = `${mapKey}_cb${cb.toFixed(1)}_sp${spec.toFixed(2)}_ss${sat.toFixed(1)}`;
        if (filterCache.has(key)) {
            return filterCache.get(key);
        }
        const defs = ensureSvgDefs();
        if (!defs) return null;

        let mapData = mapDataCache.get(mapKey);
        if (!mapData) {
            mapData = generateBevelMapData(W, H, r, bevel, thk, cap, effScale, mag, oob);
            if (!mapData) return null;
            mapDataCache.set(mapKey, mapData);
        }

        const filterId = `lg-filter-${++filterSeq}`;
        const built = buildFilterElement(filterId, W, H, mapData.dataUrl, mapData.specUrl, cb, effScale, spec, sat);
        defs.appendChild(built.filter);

        const entry = { filterId, effScale, cb, spec, specSat: sat, mapData };
        filterCache.set(key, entry);
        return entry;
    }

    function ensureLiveFluidFilter(el, entry) {
        const { mapData, cb, effScale, spec, specSat } = entry;
        const specKey = `${mapData.W}x${mapData.H}_s${effScale}_cb${cb.toFixed(1)}_sp${spec.toFixed(2)}_ss${specSat.toFixed(1)}`;
        if (el._lgLiveFilter && el._lgLiveSpecKey === specKey) {
            return el._lgLiveFilter;
        }
        const defs = ensureSvgDefs();
        if (!defs) return null;
        if (el._lgLiveFilter && el._lgLiveFilter.filter && el._lgLiveFilter.filter.parentNode) {
            el._lgLiveFilter.filter.parentNode.removeChild(el._lgLiveFilter.filter);
        }
        const filterId = `lg-filter-fluid-${++filterSeq}`;
        const built = buildFilterElement(filterId, mapData.W, mapData.H, mapData.dataUrl, mapData.specUrl, cb, effScale, spec, specSat);
        defs.appendChild(built.filter);
        el._lgLiveFilter = built;
        el._lgLiveSpecKey = specKey;
        return built;
    }

    function renderFluidFrame(el, state, mapData, cursorX, cursorY, dispX, dispY) {
        const { fluidW, fluidH, W, H, maxDispPx, fluidBasePxX, fluidBasePxY, fluidPxX, fluidPxY, fluidFade } = mapData;
        const profile = el._lgProfile;
        if (!profile) return;

        const len = fluidW * fluidH;
        if (!state.xBytes || state.xBytes.length !== len) {
            state.xBytes = new Uint8Array(len);
            state.yBytes = new Uint8Array(len);
        }
        const xBytes = state.xBytes;
        const yBytes = state.yBytes;
        const reach = (Number(profile.fluidRadius) || 0.35) * Math.min(W, H);
        const cpx = (cursorX - 0.5) * W;
        const cpy = (cursorY - 0.5) * H;

        for (let i = 0; i < len; i++) {
            let bx = fluidBasePxX[i];
            let by = fluidBasePxY[i];
            const fade = fluidFade[i];
            if (fade > 0 && reach > 0) {
                const dist = Math.hypot(fluidPxX[i] - cpx, fluidPxY[i] - cpy);
                if (dist < reach) {
                    const influence = (1 - smoothstep(0, reach, dist)) * fade;
                    bx -= dispX * influence;
                    by -= dispY * influence;
                }
            }
            const dx = Math.max(-1, Math.min(1, bx / maxDispPx));
            const dy = Math.max(-1, Math.min(1, by / maxDispPx));
            xBytes[i] = clamp255(127.5 + dx * 127.5);
            yBytes[i] = clamp255(127.5 + dy * 127.5);
        }

        const frameUrl = packedFieldPng(fluidW, fluidH, xBytes, yBytes);
        const liveFilter = el._lgLiveFilter;
        if (!liveFilter || !liveFilter.feImage) return;

        // Atomic swap via Image.decode() prevents blank-frame flicker on fast cursor moves
        if (!state.pendingDecode) {
            state.pendingDecode = true;
            if (!state.preloader) state.preloader = new Image();
            state.preloader.src = frameUrl;
            const commit = () => {
                state.pendingDecode = false;
                if (state.active && el._lgLiveFilter === liveFilter) {
                    liveFilter.feImage.setAttribute('href', frameUrl);
                }
            };
            if (typeof state.preloader.decode === 'function') {
                state.preloader.decode().then(commit).catch(() => {
                    state.pendingDecode = false;
                });
            } else {
                commit();
            }
        }
    }

    function stepFluidInteraction(el) {
        const state = el._lgFluid;
        if (!state) return;
        state.rafId = 0;

        const profile = el._lgProfile;
        const entry = el._lgStaticEntry;
        if (!el.isConnected || !profile || !profile.fluid || !entry || !supportsSvgBackdrop) {
            state.active = false;
            return;
        }

        const now = performance.now();
        const dt = Math.min(48, Math.max(1, now - (state.time || now)));
        state.time = now;

        const viscosity = Number(profile.fluidViscosity) || 0.65;
        const strength = Number(profile.fluidStrength) || 0.5;
        const follow = 1 - Math.exp(-dt / (25 + viscosity * 180));
        const settle = 1 - Math.exp(-dt / (80 + viscosity * 620));

        state.fx += (state.targetX - state.fx) * follow;
        state.fy += (state.targetY - state.fy) * follow;

        const minSide = Math.min(entry.mapData.W, entry.mapData.H);
        const speed = Math.hypot(state.pvx, state.pvy);
        const decay = Math.exp(-Math.max(0, now - state.lastMoveTime) / 70);
        const amount = Math.min(minSide * 0.11, speed * 42) * strength * decay;

        let targetDx = 0;
        let targetDy = 0;
        if (speed > 0.001 && amount > 0.01) {
            targetDx = (state.pvx / speed) * amount;
            targetDy = (state.pvy / speed) * amount;
        }

        const curMag = Math.hypot(state.dispX, state.dispY);
        const tgtMag = Math.hypot(targetDx, targetDy);
        const easing = tgtMag > curMag ? follow : settle;
        state.dispX += (targetDx - state.dispX) * easing;
        state.dispY += (targetDy - state.dispY) * easing;

        const nextMag = Math.hypot(state.dispX, state.dispY);
        if (nextMag < 0.08 && now - state.lastMoveTime > 90) {
            state.dispX = 0;
            state.dispY = 0;
            state.active = false;
            const staticVal = el._lgStaticValue;
            if (staticVal && el.style.getPropertyValue('--lg-backdrop') !== staticVal) {
                el.style.setProperty('--lg-backdrop', staticVal);
            }
            return;
        }

        state.active = true;
        const live = ensureLiveFluidFilter(el, entry);
        if (live) {
            const liveVal = `url(#${live.filterId}) saturate(${profile.saturate}%) brightness(${profile.brightness}) contrast(${profile.contrast || 1.04})`;
            if (el.style.getPropertyValue('--lg-backdrop') !== liveVal) {
                el.style.setProperty('--lg-backdrop', liveVal);
            }
            renderFluidFrame(el, state, entry.mapData, state.fx, state.fy, state.dispX, state.dispY);
        }

        state.rafId = requestAnimationFrame(() => stepFluidInteraction(el));
    }

    function bindPointerLighting(el) {
        if (pointerBoundElements.has(el)) return;
        pointerBoundElements.add(el);
        el.classList.add('lg-surface');

        let rafId = 0;
        let lastX = 0;
        let lastY = 0;

        const updateVars = () => {
            rafId = 0;
            const rect = el.getBoundingClientRect();
            if (rect.width < 4 || rect.height < 4) return;
            const rx = Math.max(0, Math.min(1, (lastX - rect.left) / rect.width));
            const ry = Math.max(0, Math.min(1, (lastY - rect.top) / rect.height));
            const angle = Math.atan2(ry - 0.5, rx - 0.5) * (180 / Math.PI) + 90;

            el.style.setProperty('--lg-mx', `${(rx * 100).toFixed(1)}%`);
            el.style.setProperty('--lg-my', `${(ry * 100).toFixed(1)}%`);
            el.style.setProperty('--lg-angle', `${angle.toFixed(1)}deg`);
        };

        const onPointer = (e) => {
            lastX = e.clientX;
            lastY = e.clientY;
            if (!rafId) {
                rafId = requestAnimationFrame(updateVars);
            }

            const profile = el._lgProfile;
            if (!profile || !profile.fluid || !supportsSvgBackdrop) return;
            const rect = el.getBoundingClientRect();
            if (rect.width < 12 || rect.height < 12) return;

            const rx = clamp01((e.clientX - rect.left) / rect.width);
            const ry = clamp01((e.clientY - rect.top) / rect.height);
            const now = performance.now();

            const state = el._lgFluid || (el._lgFluid = {
                active: false,
                time: now,
                lastMoveTime: now,
                lastPtrTime: now,
                lastClientX: e.clientX,
                lastClientY: e.clientY,
                targetX: rx,
                targetY: ry,
                fx: rx,
                fy: ry,
                pvx: 0,
                pvy: 0,
                dispX: 0,
                dispY: 0,
                rafId: 0,
                pendingDecode: false,
                canvas: null,
                ctx: null,
                imgData: null,
                preloader: null
            });

            const dtPtr = now - state.lastPtrTime;
            if (dtPtr > 2 && dtPtr < 90) {
                state.pvx = (e.clientX - state.lastClientX) / dtPtr;
                state.pvy = (e.clientY - state.lastClientY) / dtPtr;
                state.lastMoveTime = now;
            } else if (dtPtr >= 90) {
                state.fx = rx;
                state.fy = ry;
                state.pvx = 0;
                state.pvy = 0;
            }
            state.targetX = rx;
            state.targetY = ry;
            state.lastPtrTime = now;
            state.lastClientX = e.clientX;
            state.lastClientY = e.clientY;

            if (!state.rafId && (Math.hypot(state.pvx, state.pvy) > 0.02 || Math.hypot(state.dispX, state.dispY) > 0.08)) {
                state.time = now;
                state.rafId = requestAnimationFrame(() => stepFluidInteraction(el));
            }
        };

        el.addEventListener('pointermove', onPointer, { passive: true });
        el.addEventListener('pointerdown', onPointer, { passive: true });
    }

    function applyOpticalFilter(el, profile) {
        if (!el || !profile) return;
        bindPointerLighting(el);

        if (!supportsSvgBackdrop) return;

        const rawW = el.offsetWidth;
        const rawH = el.offsetHeight;
        if (rawW < 8 || rawH < 8) return;

        const W = Math.max(16, Math.round(rawW / 2) * 2);
        const H = Math.max(16, Math.round(rawH / 2) * 2);
        const computed = getComputedStyle(el);
        const radius = parseFloat(computed.borderTopLeftRadius) || 16;

        // Quantized viewport OOB attenuation for edge refraction safety
        let oob = null;
        if (typeof window !== 'undefined' && rawW > 24 && rawH > 24) {
            const rect = el.getBoundingClientRect();
            if (rect.width > 12 && rect.height > 12) {
                const bv = profile.bevel;
                const q = (m) => m < bv ? Math.round(clamp01(m / bv) * 4) / 4 : 1;
                const left = q(rect.left);
                const top = q(rect.top);
                const right = q(window.innerWidth - rect.right);
                const bottom = q(window.innerHeight - rect.bottom);
                if (left < 1 || right < 1 || top < 1 || bottom < 1) {
                    oob = { left, right, top, bottom };
                }
            }
        }

        const entry = getOrCreateFilter(
            W, H, radius,
            profile.bevel, profile.thickness, profile.maxCap,
            profile.scale, profile.coreBlur,
            profile.lensMag, profile.specular, profile.specSat, oob
        );
        if (!entry) return;

        el._lgStaticEntry = entry;
        const value = `url(#${entry.filterId}) saturate(${profile.saturate}%) brightness(${profile.brightness}) contrast(${profile.contrast || 1.04})`;
        el._lgStaticValue = value;
        if (!(el._lgFluid && el._lgFluid.active) && el.style.getPropertyValue('--lg-backdrop') !== value) {
            el.style.setProperty('--lg-backdrop', value);
        }
    }

    function ensureObserver() {
        if (resizeObserver || typeof ResizeObserver !== 'function') return resizeObserver;
        resizeObserver = new ResizeObserver((entries) => {
            for (const entry of entries) {
                const el = entry.target;
                const profile = el._lgProfile;
                if (profile) {
                    applyOpticalFilter(el, profile);
                }
            }
        });
        return resizeObserver;
    }

    function attach(el, profile) {
        if (!el || !profile) return;
        el._lgProfile = profile;
        if (!observedElements.has(el)) {
            observedElements.add(el);
            const obs = ensureObserver();
            if (obs) obs.observe(el);
        }
        applyOpticalFilter(el, profile);
    }

    /**
     * Video 0:07 Toggle Switch Liquid Droplet Morph & Drag Physics
     */
    function initLiquidSwitches() {
        document.querySelectorAll('label.switch').forEach((sw) => {
            if (boundSwitches.has(sw)) return;
            const input = sw.querySelector('input[type="checkbox"]');
            const slider = sw.querySelector('.slider');
            if (!input || !slider) return;
            boundSwitches.add(sw);

            let thumb = slider.querySelector('.lg-switch-thumb');
            if (!thumb) {
                thumb = document.createElement('span');
                thumb.className = 'lg-switch-thumb';
                slider.appendChild(thumb);
            }
            slider.classList.add('has-lg-thumb');

            let settleTimer = 0;
            let dragging = false;
            let startX = 0;
            let baseX = 0;
            let didMove = false;
            let lastDragX = 0;

            const settleLater = (ms) => {
                clearTimeout(settleTimer);
                settleTimer = setTimeout(() => {
                    sw.classList.remove('is-liquid-active');
                    sw.style.removeProperty('--sw-sx');
                }, ms);
            };

            const onPointerMove = (e) => {
                if (!dragging) return;
                const dx = e.clientX - startX;
                if (Math.abs(dx) > 3) didMove = true;
                const nextX = Math.max(0, Math.min(20, baseX + dx));
                const vel = Math.min(0.16, Math.abs(e.clientX - lastDragX) * 0.012);
                lastDragX = e.clientX;
                sw.style.setProperty('--sw-x', `${nextX.toFixed(1)}px`);
                sw.style.setProperty('--sw-sx', (1 + vel).toFixed(3));
            };

            const onPointerUp = (e) => {
                if (!dragging) return;
                dragging = false;
                sw.classList.remove('is-dragging');
                window.removeEventListener('pointermove', onPointerMove);
                window.removeEventListener('pointerup', onPointerUp);
                window.removeEventListener('pointercancel', onPointerUp);

                if (didMove) {
                    const rect = slider.getBoundingClientRect();
                    const curX = Math.max(0, Math.min(20, baseX + (e.clientX - startX)));
                    const wantChecked = rect.width > 0 ? curX >= 10 : input.checked;
                    sw.style.removeProperty('--sw-x');
                    if (input.checked !== wantChecked) {
                        input.checked = wantChecked;
                        input.dispatchEvent(new Event('change', { bubbles: true }));
                    }
                    sw.dataset.lgSuppressClick = '1';
                    setTimeout(() => { delete sw.dataset.lgSuppressClick; }, 60);
                    settleLater(16);
                } else {
                    sw.style.removeProperty('--sw-x');
                    settleLater(120);
                }
            };

            sw.addEventListener('pointerdown', (e) => {
                if (e.button && e.button !== 0) return;
                clearTimeout(settleTimer);
                dragging = true;
                didMove = false;
                startX = e.clientX;
                lastDragX = e.clientX;
                baseX = input.checked ? 20 : 0;
                sw.classList.add('is-liquid-active', 'is-dragging');
                if (!thumb.style.getPropertyValue('--lg-backdrop')) refresh();
                window.addEventListener('pointermove', onPointerMove);
                window.addEventListener('pointerup', onPointerUp);
                window.addEventListener('pointercancel', onPointerUp);
            });

            sw.addEventListener('click', (e) => {
                if (sw.dataset.lgSuppressClick) {
                    e.preventDefault();
                    e.stopPropagation();
                }
            }, true);

            input.addEventListener('change', () => {
                if (!dragging) {
                    sw.classList.add('is-liquid-active');
                    if (!thumb.style.getPropertyValue('--lg-backdrop')) refresh();
                    settleLater(140);
                }
            });
        });
    }

    /**
     * Video 0:08-0:09 Segmented Control Glider Pop-Out Droplet & Drag Scrubbing
     */
    function initLiquidOptionSelectors() {
        document.querySelectorAll('.option-selector').forEach((selector) => {
            if (boundSelectors.has(selector)) return;
            boundSelectors.add(selector);

            let settleTimer = 0;
            let dragging = false;
            let startX = 0;
            let startLeft = 0;
            let gliderW = 0;
            let maxLeft = 0;
            let didDrag = false;
            let lastX = 0;

            const getGlider = () => selector.querySelector('.selector-glider');

            const activateLens = () => {
                const glider = getGlider();
                if (!glider) return null;
                clearTimeout(settleTimer);
                glider.classList.add('is-liquid-lens');
                if (!glider.style.getPropertyValue('--lg-backdrop')) refresh();
                return glider;
            };

            const settleLensLater = (ms) => {
                clearTimeout(settleTimer);
                settleTimer = setTimeout(() => {
                    const glider = getGlider();
                    if (glider) {
                        glider.classList.remove('is-liquid-lens', 'is-dragging');
                        glider.style.removeProperty('--lg-sx');
                        glider.style.removeProperty('--lg-sy');
                    }
                }, ms);
            };

            const onPointerMove = (e) => {
                if (!dragging) return;
                const glider = getGlider();
                if (!glider) return;
                const dx = e.clientX - startX;
                if (Math.abs(dx) > 4) didDrag = true;
                if (!didDrag) return;
                glider.classList.add('is-dragging');
                const nextLeft = Math.max(2, Math.min(maxLeft, startLeft + dx));
                const vel = Math.min(0.18, Math.abs(e.clientX - lastX) * 0.012);
                lastX = e.clientX;
                glider.style.setProperty('--lg-sx', (1 + vel).toFixed(3));
                glider.style.setProperty('--lg-sy', (1 - vel * 0.45).toFixed(3));
                glider.style.transform = `translate3d(${nextLeft.toFixed(1)}px, 0, 0)`;
            };

            const onPointerUp = (e) => {
                if (!dragging) return;
                dragging = false;
                window.removeEventListener('pointermove', onPointerMove);
                window.removeEventListener('pointerup', onPointerUp);
                window.removeEventListener('pointercancel', onPointerUp);

                const glider = getGlider();
                if (glider) {
                    glider.classList.remove('is-dragging');
                    glider.style.removeProperty('--lg-sx');
                    glider.style.removeProperty('--lg-sy');
                }

                if (didDrag && glider) {
                    const sRect = selector.getBoundingClientRect();
                    const gRect = glider.getBoundingClientRect();
                    const centerX = gRect.left + gRect.width * 0.5;
                    const btns = Array.from(selector.querySelectorAll('button'));
                    let bestBtn = null;
                    let bestDist = Infinity;
                    btns.forEach((b) => {
                        const r = b.getBoundingClientRect();
                        const d = Math.abs(centerX - (r.left + r.width * 0.5));
                        if (d < bestDist) {
                            bestDist = d;
                            bestBtn = b;
                        }
                    });
                    if (bestBtn) {
                        selector.dataset.lgSuppressClick = '1';
                        setTimeout(() => { delete selector.dataset.lgSuppressClick; }, 60);
                        bestBtn.click();
                    } else if (sRect.width > 0) {
                        glider.style.transform = `translate3d(${startLeft}px, 0, 0)`;
                    }
                }
                settleLensLater(didDrag ? 16 : 110);
            };

            selector.addEventListener('pointerdown', (e) => {
                if (e.button && e.button !== 0) return;
                const glider = activateLens();
                if (!glider) return;
                const sRect = selector.getBoundingClientRect();
                const gRect = glider.getBoundingClientRect();
                dragging = true;
                didDrag = false;
                startX = e.clientX;
                lastX = e.clientX;
                startLeft = gRect.width > 0 ? (gRect.left - sRect.left) : 3;
                gliderW = gRect.width || 60;
                maxLeft = Math.max(3, sRect.width - gliderW - 3);
                window.addEventListener('pointermove', onPointerMove);
                window.addEventListener('pointerup', onPointerUp);
                window.addEventListener('pointercancel', onPointerUp);
            });

            selector.addEventListener('click', (e) => {
                if (selector.dataset.lgSuppressClick && e.isTrusted) {
                    e.preventDefault();
                    e.stopPropagation();
                    return;
                }
                activateLens();
                settleLensLater(didDrag ? 16 : 110);
            }, true);
        });
    }

    /**
     * Hue Slider Handle Liquid Droplet Lens
     */
    function initLiquidHueSlider() {
        document.querySelectorAll('#hue-slider-container').forEach((container) => {
            if (boundHueContainers.has(container)) return;
            boundHueContainers.add(container);
            const handle = container.querySelector('#hue-slider-handle');
            if (!handle) return;

            const onUp = () => {
                handle.classList.remove('is-liquid-active');
                window.removeEventListener('pointerup', onUp);
                window.removeEventListener('pointercancel', onUp);
            };

            container.addEventListener('pointerdown', () => {
                handle.classList.add('is-liquid-active');
                refresh();
                window.addEventListener('pointerup', onUp);
                window.addEventListener('pointercancel', onUp);
            });
        });
    }

    function refresh() {
        initLiquidSwitches();
        initLiquidOptionSelectors();
        initLiquidHueSlider();
        for (const profile of TARGET_PROFILES) {
            const nodes = document.querySelectorAll(profile.selector);
            nodes.forEach((el) => attach(el, profile));
        }
    }

    function init() {
        refresh();
        if (document.fonts && document.fonts.ready) {
            document.fonts.ready.then(refresh).catch(() => {});
        }
    }

    window.LiquidGlass = {
        refresh,
        attach
    };

    function scheduleInit() {
        const run = () => {
            if (typeof window.requestIdleCallback === 'function') {
                window.requestIdleCallback(init, { timeout: 1200 });
            } else {
                setTimeout(init, 120);
            }
        };
        if (document.readyState === 'complete') {
            run();
        } else {
            window.addEventListener('load', run, { once: true });
        }
    }

    scheduleInit();
})();
