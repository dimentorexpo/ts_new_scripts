/* =========================================================
   TSM Chat Menu — добавление / удаление чата между пользователями
   ========================================================= */

const win_addChatMenu = `
<div class="tsm-window-grab">
    <div class="tsm-window-header">
        <span class="tsm-window-title">${tsmIcon("chat", 15)} Чат между пользователями</span>
        <button type="button" class="tsm-btn tsm-btn-hide tsm-btn-icon" title="Скрыть" aria-label="Скрыть" id="hideMeAddChatMenu">${tsmIcon("close")}</button>
    </div>
    <div class="tsm-chat-grid">
        <label class="tsm-field-stack">
            <span class="tsm-field-label">ID преподавателя</span>
            <input id="userid1" class="tsm-input" inputmode="numeric" autocomplete="off" placeholder="teacherId">
        </label>
        <label class="tsm-field-stack">
            <span class="tsm-field-label">ID второго участника</span>
            <input id="userid2" class="tsm-input" inputmode="numeric" autocomplete="off" placeholder="userId">
        </label>
    </div>
    <div class="tsm-action-row tsm-mt-12">
        <button type="button" class="tsm-btn tsm-btn-primary" id="addChat">Добавить чат</button>
        <button type="button" class="tsm-btn tsm-btn-danger" id="RemoveChat">Удалить чат</button>
    </div>
    <div id="outputstatus" class="tsm-status" role="status"></div>
</div>`;

const CHAT_MANAGEMENT_URL = "https://communications.skyeng.ru/gateway/support/chat-management";
const CHAT_FORM_BOUNDARY = "----TSMChatFormBoundary7f3a9c";

const wintAddChatMenu = createTSMWindow("AFMS_addChatMenu", "winTopAddChatMenu", "winLeftAddChatMenu", win_addChatMenu);
wintAddChatMenu.className = "tsm-window tsm-window-chat";

/* FIX: по RFC 2046 каждая граница в теле начинается с "--" + boundary.
   Раньше в теле стоял boundary без префикса, и сервер получал битое тело формы. */
function buildChatFormData(parts) {
    const body = parts.map(([name, value]) =>
        `--${CHAT_FORM_BOUNDARY}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`
    ).join("");
    return `${body}--${CHAT_FORM_BOUNDARY}--\r\n`;
}

function buildChatManagementOptions(firstUserId, secondUserId, action) {
    return {
        method: "POST",
        credentials: "include",
        headers: {
            "accept": "*/*",
            "accept-language": "ru,en;q=0.9,ru-RU;q=0.8",
            "content-type": `multipart/form-data; boundary=${CHAT_FORM_BOUNDARY}`,
            "x-requested-with": "XMLHttpRequest"
        },
        body: buildChatFormData([
            ["first_user_id", firstUserId],
            ["second_user_id", secondUserId],
            ["action", action]
        ]),
        referrer: CHAT_MANAGEMENT_URL,
        referrerPolicy: "strict-origin-when-cross-origin",
        mode: "cors"
    };
}

let chatStatusTimer = null;
function showChatStatus(text, kind) {
    const status = tsmById("outputstatus");
    status.textContent = text;
    status.className = `tsm-status tsm-status-${kind} tsm-status-visible`;
    clearTimeout(chatStatusTimer);
    /* Ошибка остаётся на экране до следующего действия — её нужно успеть прочитать */
    if (kind === "error") return;
    chatStatusTimer = setTimeout(() => {
        status.className = "tsm-status";
    }, 4000);
}

/* Вместо ответа пришла страница входа (сессия истекла) — операция НЕ выполнена */
function isChatLoginPage(response) {
    if (response?.finalUrl) {
        try {
            const url = new URL(response.finalUrl);
            if (url.origin !== new URL(CHAT_MANAGEMENT_URL).origin || /\/(login|auth|sign-?in)\b/i.test(url.pathname)) return true;
        } catch { /* адрес не разобрать — смотрим на содержимое */ }
    }
    const text = String(response?.fetchAnswer || "");
    return /<(!doctype|html|form|input)\b/i.test(text) && /type=["']?password/i.test(text);
}

function checkChatResponseError(text) {
    if (!text) return null;
    try {
        const json = JSON.parse(text);
        if (json.success === false) return json.error || json.message || "Ошибка операции";
        if (json.error) return typeof json.error === "string" ? json.error : (json.error.message || JSON.stringify(json.error));
        if (json.status && json.status !== "success" && json.status !== "ok") {
            return json.message || json.error || `Статус: ${json.status}`;
        }
        if (json.message && /не найден|ошибка|error|fail/i.test(json.message)) {
            return json.message;
        }
    } catch {
        if (/не найден|ошибка|error|not found|пользовател[ья]/i.test(text)) {
            const doc = new DOMParser().parseFromString(text, "text/html");
            const errEl = doc.querySelector(".error, .alert, .message, .text-danger, p, body");
            const extracted = errEl?.textContent?.trim() || text.trim();
            if (/не найден|ошибка|error|not found/i.test(extracted)) {
                return extracted.slice(0, 150);
            }
        }
    }
    return null;
}

async function manageChat(action, button) {
    const first = parseSingleId(tsmById("userid1").value);
    const second = parseSingleId(tsmById("userid2").value);
    const firstUserId = first.id;
    const secondUserId = second.id;

    if (first.several || second.several) {
        showChatStatus(`В поле «${first.several ? "ID преподавателя" : "ID второго участника"}» несколько ID или лишние цифры — оставьте один ID`, "error");
        return;
    }

    if (!firstUserId || !secondUserId) {
        showChatStatus("Укажите оба ID — только цифры", "error");
        return;
    }
    if (firstUserId === secondUserId) {
        showChatStatus("ID участников совпадают", "error");
        return;
    }

    if (action !== "add") {
        const confirmed = await tsmConfirm({
            title: "Удалить чат",
            message: `Чат между пользователями ${firstUserId} и ${secondUserId} будет удалён.`,
            okText: "Удалить чат",
            danger: true
        });
        if (!confirmed) return;
    }

    setBusy(button, true);
    const response = await sendRuntimeMessage({
        action: "getOvercomeCORS",
        fetchURL: CHAT_MANAGEMENT_URL,
        requestOptions: buildChatManagementOptions(firstUserId, secondUserId, action)
    });
    setBusy(button, false);

    let backendError = null;
    if (response?.success) {
        backendError = isChatLoginPage(response)
            ? "сессия истекла — войдите в communications.skyeng.ru и повторите"
            : checkChatResponseError(response.fetchAnswer);
    }

    if (response?.success && !backendError) {
        showChatStatus(action === "add" ? "Чат добавлен" : "Чат удалён", action === "add" ? "ok" : "warn");
    } else {
        const verb = action === "add" ? "добавить" : "удалить";
        const errorMsg = backendError || response?.error || "нет ответа";
        showChatStatus(`Не удалось ${verb} чат: ${errorMsg}`, "error");
        console.error("[TSM Чаты]", response, backendError);
    }
}

tsmById("addChat").addEventListener("click", function () { manageChat("add", this); });
tsmById("RemoveChat").addEventListener("click", function () { manageChat("remove", this); });
tsmById("hideMeAddChatMenu").onclick = () => { wintAddChatMenu.style.display = "none"; };

["userid1", "userid2"].forEach((id) => {
    tsmById(id).addEventListener("keydown", (event) => {
        if (event.key === "Enter") manageChat("add", tsmById("addChat"));
    });
});

async function OpenAddChatMenu() {
    if (!toggleTSMWindow(wintAddChatMenu)) return;
    const firstInput = tsmById("userid1");
    if (!firstInput.value) {
        const userId = await getUserId();
        /* Пока ждали ответа, ID могли ввести вручную — введённое не затираем и фокус не уводим */
        if (firstInput.value || tsmById("userid2").value) return;
        if (userId) firstInput.value = userId;
    }
    tsmById(firstInput.value ? "userid2" : "userid1").focus();
}
