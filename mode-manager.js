/* ==========================================================================
   mode-manager.js — Contextual Mode Switcher & Gesture Controller
   Manages: general | travel | research
   Persists: localStorage['bCalc_active_mode'] (auto-synced via firebase-sync.js)
   Events:   window 'bCalc:modeChanged' -> { detail: { mode, prevMode, isInit, viaSwipe } }
   ========================================================================== */
(function () {
    'use strict';

    const STORAGE_KEY = 'bCalc_active_mode';
    const MODES = ['general', 'travel', 'research'];
    const MODE_META = {
        general: {
            id: 'general',
            svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="2" width="16" height="20" rx="2"/><line x1="8" y1="6" x2="16" y2="6"/><line x1="8" y1="10" x2="8.01" y2="10"/><line x1="12" y1="10" x2="12.01" y2="10"/><line x1="16" y1="10" x2="16.01" y2="10"/><line x1="8" y1="14" x2="8.01" y2="14"/><line x1="12" y1="14" x2="12.01" y2="14"/><line x1="16" y1="14" x2="16.01" y2="14"/></svg>',
            shortKey: 'modeGeneralShort',
            nameKey: 'modeGeneralName',
            descKey: 'modeGeneralDesc',
            fallbackShort: '一般',
            fallbackName: '一般商務'
        },
        travel: {
            id: 'travel',
            svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/></svg>',
            shortKey: 'modeTravelShort',
            nameKey: 'modeTravelName',
            descKey: 'modeTravelDesc',
            fallbackShort: '旅遊',
            fallbackName: '旅遊模式'
        },
        research: {
            id: 'research',
            svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="M7 15c2-6 4-6 6 0s4 6 6-3"/></svg>',
            shortKey: 'modeResearchShort',
            nameKey: 'modeResearchName',
            descKey: 'modeResearchDesc',
            fallbackShort: '研究',
            fallbackName: '方程式研究'
        }
    };

    let currentMode = loadSavedMode();
    let isPopoverOpen = false;
    let pillCollapseTimer = null;

    function schedulePillCollapse(ms = 3000) {
        const pillEl = document.getElementById('mode-switcher-pill');
        if (!pillEl) return;
        clearTimeout(pillCollapseTimer);
        pillEl.classList.remove('is-compact');
        if (window.innerWidth <= 520 && !isPopoverOpen) {
            pillCollapseTimer = setTimeout(() => {
                if (!isPopoverOpen && window.innerWidth <= 520) {
                    pillEl.classList.add('is-compact');
                }
            }, ms);
        }
    }

    function loadSavedMode() {
        try {
            const saved = localStorage.getItem(STORAGE_KEY);
            if (saved && MODES.includes(saved)) return saved;
        } catch (e) {}
        return 'general';
    }

    function getLang() {
        try {
            if (window.bCalcBridge && typeof window.bCalcBridge.getCurrentLang === 'function') {
                return window.bCalcBridge.getCurrentLang();
            }
            return localStorage.getItem('bCalc_lang') || 'en';
        } catch (e) {
            return 'en';
        }
    }

    function t(key, fallback) {
        const lang = getLang();
        if (window.I18N && window.I18N[lang] && window.I18N[lang][key]) {
            return window.I18N[lang][key];
        }
        return fallback;
    }

    function vibrate(isStrong) {
        if (window.bCalcBridge && typeof window.bCalcBridge.triggerVibration === 'function') {
            window.bCalcBridge.triggerVibration(!!isStrong);
        }
    }

    function showToast(msg) {
        if (typeof window.showToastMsg === 'function') {
            window.showToastMsg(msg);
        } else if (window.bCalcBridge && typeof window.bCalcBridge.showToastMsg === 'function') {
            window.bCalcBridge.showToastMsg(msg);
        }
    }

    function applyBodyMode(mode) {
        if (document.body) {
            document.body.dataset.bcalcMode = mode;
        }
    }

    function updatePillUI() {
        const meta = MODE_META[currentMode] || MODE_META.general;
        const iconEl = document.getElementById('mode-pill-icon');
        const labelEl = document.getElementById('mode-pill-label');
        const pillEl = document.getElementById('mode-switcher-pill');

        if (iconEl) iconEl.innerHTML = meta.svg;
        if (labelEl) {
            labelEl.dataset.i18n = meta.shortKey;
            labelEl.textContent = t(meta.shortKey, meta.fallbackShort);
        }
        if (pillEl) {
            pillEl.setAttribute('aria-expanded', isPopoverOpen ? 'true' : 'false');
            pillEl.classList.toggle('is-open', isPopoverOpen);
        }

        document.querySelectorAll('.mode-popover-item[data-mode]').forEach((item) => {
            const isActive = item.dataset.mode === currentMode;
            item.classList.toggle('active', isActive);
            item.setAttribute('aria-selected', isActive ? 'true' : 'false');
        });
        if (window.LiquidGlass && typeof window.LiquidGlass.refresh === 'function') {
            window.LiquidGlass.refresh();
        }
    }

    function syncPopoverMorphScale(popover) {
        const pillEl = document.getElementById('mode-switcher-pill');
        if (!pillEl || !popover) return;
        const pW = pillEl.offsetWidth || 104;
        const pH = pillEl.offsetHeight || 34;
        const mW = popover.offsetWidth || 200;
        const mH = popover.offsetHeight || 132;
        popover.style.setProperty('--pill-scale-x', Math.max(0.2, Math.min(1, pW / mW)).toFixed(3));
        popover.style.setProperty('--pill-scale-y', Math.max(0.15, Math.min(1, pH / mH)).toFixed(3));
    }

    function openPopover() {
        const popover = document.getElementById('mode-popover');
        if (!popover) return;
        syncPopoverMorphScale(popover);
        isPopoverOpen = true;
        popover.classList.add('open');
        updatePillUI();
        if (window.LiquidGlass && typeof window.LiquidGlass.refresh === 'function') {
            window.LiquidGlass.refresh();
        }
    }

    function closePopover() {
        const popover = document.getElementById('mode-popover');
        if (!popover) return;
        syncPopoverMorphScale(popover);
        isPopoverOpen = false;
        popover.classList.remove('open');
        updatePillUI();
    }

    function togglePopover() {
        vibrate(false);
        if (isPopoverOpen) closePopover();
        else openPopover();
    }

    function setMode(modeId, options = {}) {
        if (!MODES.includes(modeId)) return;
        const prevMode = currentMode;
        const isInit = !!options.isInit;
        const viaSwipe = !!options.viaSwipe;

        if (!isInit && prevMode === modeId) {
            closePopover();
            return;
        }

        currentMode = modeId;
        applyBodyMode(currentMode);

        try {
            if (!isInit) {
                localStorage.setItem(STORAGE_KEY, currentMode);
            }
        } catch (e) {}

        updatePillUI();
        closePopover();

        if (!isInit) {
            vibrate(viaSwipe);
            const meta = MODE_META[currentMode];
            const modeName = t(meta.nameKey, meta.fallbackName);
            const toastTpl = t('toastModeSwitched', 'Mode: {mode}');
            showToast(toastTpl.replace('{mode}', modeName));
        }

        schedulePillCollapse(3000);

        window.dispatchEvent(new CustomEvent('bCalc:modeChanged', {
            detail: {
                mode: currentMode,
                prevMode,
                isInit,
                viaSwipe
            }
        }));
    }

    function cycleMode(direction = 1) {
        const idx = MODES.indexOf(currentMode);
        const nextIdx = (idx + direction + MODES.length) % MODES.length;
        setMode(MODES[nextIdx], { viaSwipe: true });
    }

    function bindEvents() {
        const pill = document.getElementById('mode-switcher-pill');
        const wrapper = document.getElementById('mode-switcher-wrapper');
        const popover = document.getElementById('mode-popover');

        if (pill) {
            pill.addEventListener('click', (e) => {
                e.stopPropagation();
                togglePopover();
            });
        }

        if (popover) {
            popover.querySelectorAll('.mode-popover-item[data-mode]').forEach((item) => {
                item.addEventListener('click', (e) => {
                    e.stopPropagation();
                    setMode(item.dataset.mode);
                });
            });
        }

        // Click outside to close popover
        document.addEventListener('pointerdown', (e) => {
            if (!isPopoverOpen) return;
            if (wrapper && !wrapper.contains(e.target)) {
                closePopover();
            }
        });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && isPopoverOpen) {
                closePopover();
            }
        });

        // Blind-operation horizontal swipe on #display-container
        const displayEl = document.getElementById('display-container');
        if (displayEl) {
            let startX = 0;
            let startY = 0;
            let startTime = 0;
            let trackingId = null;

            displayEl.addEventListener('pointerdown', (e) => {
                if (e.button !== undefined && e.button !== 0) return;
                if (e.target.closest('.mem-indicator, .trig-mode-indicator')) return;
                trackingId = e.pointerId;
                startX = e.clientX;
                startY = e.clientY;
                startTime = Date.now();
            }, { passive: true });

            displayEl.addEventListener('pointerup', (e) => {
                if (trackingId !== e.pointerId) return;
                trackingId = null;
                const dx = e.clientX - startX;
                const dy = e.clientY - startY;
                const dt = Date.now() - startTime;

                if (dt < 650 && Math.abs(dx) >= 52 && Math.abs(dx) > Math.abs(dy) * 1.5) {
                    if (dx < 0) cycleMode(1);
                    else cycleMode(-1);
                }
            }, { passive: true });

            displayEl.addEventListener('pointercancel', () => {
                trackingId = null;
            }, { passive: true });
        }
        window.addEventListener('resize', () => {
            if (window.innerWidth > 520) {
                const pillEl = document.getElementById('mode-switcher-pill');
                if (pillEl) pillEl.classList.remove('is-compact');
                clearTimeout(pillCollapseTimer);
            } else {
                schedulePillCollapse(3000);
            }
        }, { passive: true });
    }

    function init() {
        applyBodyMode(currentMode);
        bindEvents();
        updatePillUI();
        // Broadcast initial mode once DOM & scripts are ready
        setMode(currentMode, { isInit: true });
    }

    window.ModeManager = {
        MODES,
        getMode: () => currentMode,
        setMode,
        cycleMode,
        refreshLabels: updatePillUI,
        closePopover
    };

    if (document.getElementById('mode-switcher-pill') || document.readyState !== 'loading') {
        init();
    } else {
        document.addEventListener('DOMContentLoaded', init);
    }
})();
