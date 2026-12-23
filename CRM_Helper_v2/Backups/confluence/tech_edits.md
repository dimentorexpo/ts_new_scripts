# 442712377: замены (остальной текст не меняется)
- Отметка: «Версия 2 · проверено на актуальность 23.12.2026»; в подвале «по коду версии 2.0.54, 23.12.2026».
- Таблица 1: версия 2.0.54; объём ~17 500 строк.
- Структура: bg.js — «прокси fetch-запросов, картинки Confluence, напоминания, проверка обновлений»; добавить Fonts/, Sounds/.
- 3.1: удалить пункт reloadExtension. Добавить: checkUpdate (chrome.runtime.requestUpdateCheck); reminder (add/update/remove/replace/fire, список в chrome.storage.local crmReminders, показ в одной вкладке). Сообщения принимаются только со страниц crm2 и video-trouble-shooter. Адреса запросов ограничены списками GET_RULES / POST_RULES, таймаут 25 с.
- 3.3, crm2: убрать OperatorStatuse. video-trouble-shooter: TroubleshooterUsers, TroubleshooterTheme, TroubleshooterStats, Troubleshooter. vimbox/student/teacher: добавить MuteLessonSoundSetting.js (isolated) рядом с MuteLessonSound.js (MAIN).
- Разрешения: storage, clipboardWrite. host_permissions: *.skyeng.ru, jira.skyeng.link, mm-time.skyeng.tech, confluence.skyeng.link, confluence.skyeng.tech, docs.google.com/forms.
- 4: удалить строку OperatorStatuse.js; добавить MuteLessonSoundSetting.js (передаёт настройку muteLessonSound в MuteLessonSound.js через атрибут data-crmh-mute-lesson) и TroubleshooterUsers/Theme/Stats.
  AlarmClock: хранит bg.js (crmReminders), копия в localStorage crm_reminders_v2; без chrome.alarms.
  ImageViewer: зум 1x/2.5x, поворот, копирование ссылки. Knowledge: кэш kbCache_v2.
  Smartroom: только преподаватели; ученикам — ссылка на доску идей.
  SettingsApp: шесть разделов, ключ crmSettingsSection. JiraSearch: плитки разделов, JQL скрыт (jiraJqlOpen).
  Link: пароль МП, поиск ссылок. Transactions: также отключённые системы.
- 5: skyauto_enabled по умолчанию 0; kbCache_v2; в chrome.storage также crmReminders, muteLessonSound, crmDepartment.
- 6: сначала установка из Chrome Web Store (обновляется сам), распакованная папка — для разработки; в zip не класть Backups.
- 7: новый адрес — в GET_RULES/POST_RULES в bg.js, новый домен — ещё и в host_permissions.
- 8: «Пользовательская инструкция» → https://confluence.skyeng.link/pages/viewpage.action?pageId=316713627
