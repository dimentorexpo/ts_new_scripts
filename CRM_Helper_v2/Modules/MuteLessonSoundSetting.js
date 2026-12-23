/**
 * MuteLessonSoundSetting.js — передаёт настройку «Без звука начала урока» в MuteLessonSound.js.
 * Тот работает в мире страницы и не видит chrome.storage, поэтому значение лежит
 * в атрибуте <html data-crmh-mute-lesson>: '0' — не глушить, иначе глушить (по умолчанию).
 */
(() => {
    'use strict';

    const KEY = 'muteLessonSound'; // тот же ключ в SettingsApp.js
    const apply = (value) => { document.documentElement.setAttribute('data-crmh-mute-lesson', value === false ? '0' : '1'); };

    try {
        chrome.storage.local.get(KEY, (res) => { if (!chrome.runtime.lastError) apply(res?.[KEY]); });
        chrome.storage.onChanged.addListener((changes, area) => {
            if (area === 'local' && changes[KEY]) apply(changes[KEY].newValue);
        });
    } catch (_) { /* расширение обновилось — до перезагрузки действует прежнее значение */ }
})();
