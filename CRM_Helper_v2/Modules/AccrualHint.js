// ============================================================
// Подсказка о компенсациях на странице начисления (billing-marketing)
// ============================================================
(() => {
    'use strict';

    const PAGE = '/accrual-operations/create';
    const HEADER = 'Компенсация за технические проблемы';
    const INFO_ID = 'chmaf-compensation-info'; // общий с ChMAF: при двух расширениях подсказка одна

    const INFO_HTML = `
        <div style="max-width:800px;margin:0 0 14px;padding:12px 16px;border:1px solid #f0d58a;border-radius:10px;background:#fffaeb;color:#3b3420;font-size:14px;line-height:1.5">
            <p style="margin:0 0 8px;color:#b42318;font-weight:700">Добавьте ссылку на баг. Если баг ещё не заведён, ссылку на тред, куда передали обращение.</p>
            <ul style="margin:0 0 8px;padding-left:20px">
                <li><b>Массовый сбой:</b> при передаче запроса указывайте ссылку не на тред, а на инцидент в Jira, например <a href="https://jira.skyeng.link/browse/DSTR-1728" target="_blank" rel="noopener">https://jira.skyeng.link/browse/DSTR-1728</a>. Если не знаете ссылку, найдите её в канале Time <a href="https://mm-time.skyeng.tech/skyeng/channels/incidents" target="_blank" rel="noopener">incidents</a>.</li>
                <li>Компенсируем, даже если неполадки были у ученика.</li>
                <li>Некритичный баг, который не срывает урок: бонусными рублями и не раньше третьего обращения по одному и тому же багу или треду, где вопрос ещё решается, а баг не заведён.</li>
                <li>У ученика нет честных оплат: передайте через <a href="https://forms.yandex.ru/cloud/6876066349363940156734b8/?page=1" target="_blank" rel="noopener">форму</a>.</li>
            </ul>
            <a href="https://confluence.skyeng.tech/pages/viewpage.action?pageId=144871997" target="_blank" rel="noopener">Все правила компенсаций</a>
        </div>
    `;

    /** Тело карточки компенсации или null, если её на странице нет. */
    function findCard() {
        if (location.pathname.replace(/\/+$/, '') !== PAGE) return null;
        const header = [...document.getElementsByClassName('card-header')].find((el) => el.textContent.trim() === HEADER);
        return header?.closest('.card')?.querySelector('.card-body') || null;
    }

    /** Подсказка стоит первой в карточке, пока карточка есть; иначе её нет. */
    function sync() {
        const info = document.getElementById(INFO_ID);
        const body = findCard();
        if (!body) { info?.remove(); return; }
        if (info?.parentElement === body) return;
        info?.remove();
        const box = document.createElement('div');
        box.id = INFO_ID;
        box.innerHTML = INFO_HTML;
        body.prepend(box);
    }

    // Форма перерисовывается при выборе операции, а на страницу можно перейти по меню
    // без перезагрузки — поэтому следим за страницей, но не чаще 5 раз в секунду
    let timer = 0;
    new MutationObserver(() => {
        timer = timer || setTimeout(() => { timer = 0; sync(); }, 200);
    }).observe(document.body, { childList: true, subtree: true });
    sync();
})();
