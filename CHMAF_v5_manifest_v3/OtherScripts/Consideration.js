// ============================================================
// Подсказка о компенсациях на странице начисления (billing-marketing)
// ============================================================

const COMPENSATION_HEADER = 'Компенсация за технические проблемы';
const COMPENSATION_INFO_ID = 'chmaf-compensation-info';

// Функция для создания окна с информацией о компенсациях
function createInfoWindow() {
    const infoContent = `
        <div style="max-width:800px;margin:0 0 14px;padding:12px 16px;border:1px solid #f0d58a;border-radius:10px;background:#fffaeb;color:#3b3420;font-size:14px;line-height:1.5">
            <p style="margin:0 0 8px;color:#b42318;font-weight:700">Добавьте ссылку на баг. Если баг ещё не заведён, ссылку на тред, куда передали обращение.</p>
            <ul style="margin:0 0 8px;padding-left:20px">
                <li>Компенсируем, даже если неполадки были у ученика.</li>
                <li>Некритичный баг, который не срывает урок: бонусными рублями и не раньше третьего обращения по одному и тому же багу или треду, где вопрос ещё решается, а баг не заведён.</li>
                <li>У ученика нет честных оплат: передайте через <a href="https://docs.google.com/forms/d/e/1FAIpQLSdXG9mi6xWtjdWos5-Cki47ZGpJdpATvdEXnNQMgcfQWg6QDA/viewform" target="_blank" rel="noopener">форму</a>.</li>
            </ul>
            <a href="https://confluence.skyeng.tech/pages/viewpage.action?pageId=144871997" target="_blank" rel="noopener">Все правила компенсаций</a>
        </div>
    `;

    const infoWindow = document.createElement('div');
    infoWindow.id = COMPENSATION_INFO_ID;
    infoWindow.style.display = 'none';
    infoWindow.innerHTML = infoContent;
    return infoWindow;
}

/** Заголовок карточки компенсации (textContent: innerText пересчитывает вёрстку). */
function findCompensationHeader() {
    return Array.from(document.getElementsByClassName('card-header')).find(
        header => header.textContent.trim() === COMPENSATION_HEADER
    );
}

// Функция для добавления информации о форме
function addInformationForm(operationSelect) {
    const infoWindow = createInfoWindow();

    function update() {
        const compensationHeader = findCompensationHeader();

        if (!compensationHeader) {
            infoWindow.style.display = 'none';
            return;
        }

        // Вставляем в тело ИМЕННО карточки компенсации, а не в первую .card-body на странице.
        // Если форма перерисовала карточку, подсказка переезжает в новую.
        const cardBody =
            compensationHeader.closest('.card')?.querySelector('.card-body') ||
            document.querySelector('.card-body');

        if (cardBody && infoWindow.parentElement !== cardBody) {
            cardBody.insertBefore(infoWindow, cardBody.firstChild);
        }
        infoWindow.style.display = '';
    }

    operationSelect.addEventListener('change', () => {
        // Карточка операции может отрисоваться чуть позже события change —
        // проверяем сразу и ещё раз после перерисовки
        update();
        setTimeout(update, 300);
    });

    // Если операция уже выбрана (возврат «назад», автозаполнение формы)
    update();
}

// Ждём появления выпадающего списка: на странице он может отрисоваться
// позже, чем запустится скрипт. Раньше в этом случае подсказка не работала вовсе.
function waitForOperationSelect(callback, timeoutMs = 15000) {
    const existing = document.getElementById('selectedOperation');
    if (existing) {
        callback(existing);
        return;
    }

    const observer = new MutationObserver(() => {
        const select = document.getElementById('selectedOperation');
        if (select) {
            observer.disconnect();
            clearTimeout(timer);
            callback(select);
        }
    });

    const timer = setTimeout(() => observer.disconnect(), timeoutMs);
    observer.observe(document.body, { childList: true, subtree: true });
}

// Проверяем адрес страницы без учёта ?параметров, #якоря и завершающего «/»
function startChecking() {
    const path = location.pathname.replace(/\/+$/, '');
    if (location.host === 'billing-marketing.skyeng.ru' && path === '/accrual-operations/create') {
        waitForOperationSelect(addInformationForm);
    }
}

// Запускаем проверку при загрузке скрипта
startChecking();