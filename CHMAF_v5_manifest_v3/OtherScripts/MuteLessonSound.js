// ============================================================
// Глушит звук начала урока (lesson-start.mp3), остальные звуки не трогает.
//
// Подключён в манифесте с "world": "MAIN": иначе подмена play()
// не видна коду страницы. chrome.* здесь не используется.
// Звук через Web Audio (decodeAudioData) модуль не ловит.
// ============================================================
(() => {
    if (window.__chmafMuteLessonSound) return;
    window.__chmafMuteLessonSound = true;

    const TARGET_SOUND = 'lesson-start.mp3';

    /**
     * Прозвучит ли сейчас звук урока. Смотрим на src, а не на currentSrc: сайт может играть
     * разные звуки одним проигрывателем, и currentSrc до загрузки хранит прошлый звук.
     */
    function isLessonSound(el) {
        if (!(el instanceof HTMLMediaElement) || el.srcObject) return false;
        const src = el.hasAttribute('src') ? el.src : el.currentSrc || el.querySelector('source[src]')?.src || '';
        return src.includes(TARGET_SOUND);
    }

    /** Для сайта звук прозвучал: он может ждать ended, чтобы продолжить. */
    function reportEnded(el) {
        if (!el.loop) setTimeout(() => el.dispatchEvent(new Event('ended')));
    }

    // 1. Запуск из кода страницы
    const originalPlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (...args) {
        if (!isLessonSound(this)) return originalPlay.apply(this, args);
        this.pause(); // этим проигрывателем мог играть прошлый звук
        reportEnded(this);
        return Promise.resolve();
    };

    // 2. Проигрыватель на странице с autoplay: play() для него никто не вызывает.
    // Автозапуск снимаем, как только стал известен файл, — до первого звука
    document.addEventListener('loadedmetadata', (event) => {
        const el = event.target;
        if (!isLessonSound(el) || !el.autoplay) return;
        el.autoplay = false;
        reportEnded(el);
    }, true);

    // 3. Запуск кнопкой самого проигрывателя или автозапуск, который не успели снять
    document.addEventListener('play', (event) => {
        const el = event.target;
        if (!isLessonSound(el)) return;
        el.pause();
        el.currentTime = 0;
        reportEnded(el);
    }, true);
})();
