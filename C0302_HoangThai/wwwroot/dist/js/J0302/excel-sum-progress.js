const form = document.getElementById("sumRowsForm");
const submit = form.querySelector('button[type="submit"]');
const panel = document.getElementById("sumRowsProgressPanel");
const progress = document.getElementById("sumRowsProgress");
const percentage = document.getElementById("sumRowsPercent");
const status = document.getElementById("sumRowsProgressStatus");
const errorMessage = document.getElementById("sumRowsError");
const download = document.getElementById("sumRowsDownload");
const xlsxType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function updateProgress(percent, message) {
    progress.value = percent;
    percentage.textContent = `${percent}%`;
    if (status.textContent !== message) status.textContent = message;
}

form.addEventListener("submit", async event => {
    event.preventDefault();
    if (submit.disabled) return;

    const data = new FormData(form);
    const fileName = data.get("sumFile").name;
    const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, "0")).join("");
    const progressUrl = new URL(form.dataset.progressUrl, location.href);
    progressUrl.searchParams.set("id", id);

    submit.disabled = true;
    panel.hidden = false;
    errorMessage.classList.add("d-none");
    download.classList.add("d-none");
    if (download.hasAttribute("href")) {
        URL.revokeObjectURL(download.href);
        download.removeAttribute("href");
    }
    updateProgress(0, "Đang tải file lên…");

    const polling = new AbortController();
    let pollTimer;
    async function pollProgress() {
        try {
            const response = await fetch(progressUrl, { signal: polling.signal });
            if (response.status === 200) {
                const current = await response.json();
                if (!polling.signal.aborted && current.percent >= progress.value) {
                    updateProgress(current.percent, current.message);
                }
            }
        } catch {
            // Yêu cầu tải file vẫn trả kết quả nếu lần kiểm tra tiến trình này bị gián đoạn.
        }
        if (!polling.signal.aborted) pollTimer = setTimeout(pollProgress, 250);
    }

    const request = new XMLHttpRequest();
    request.upload.addEventListener("progress", event => {
        if (event.lengthComputable) {
            updateProgress(Math.round(35 * event.loaded / event.total), "Đang tải file lên…");
        }
    });
    request.upload.addEventListener("load", () => {
        updateProgress(35, "Đã tải lên. Đang chờ xử lý…");
        void pollProgress();
    });
    request.addEventListener("progress", () => {
        if (request.status === 200 && request.getResponseHeader("Content-Type") === xlsxType) {
            updateProgress(99, "Đang nhận file Excel kết quả…");
        }
    });

    try {
        await new Promise((resolve, reject) => {
            request.addEventListener("load", resolve, { once: true });
            request.addEventListener("error", () => reject(new Error("Mất kết nối khi xử lý file. Vui lòng thử lại.")), { once: true });
            request.open("POST", form.action);
            request.responseType = "blob";
            request.setRequestHeader("X-Excel-Sum-Id", id);
            request.send(data);
        });

        if (request.status !== 200 || request.response?.type !== xlsxType) {
            const responseError = request.response?.type.includes("application/json")
                ? JSON.parse(await request.response.text())
                : null;
            throw new Error(responseError?.message ?? "Không nhận được file Excel kết quả. Vui lòng thử lại.");
        }

        updateProgress(100, "Đã gộp xong. File Excel sẵn sàng tải.");
        download.href = URL.createObjectURL(request.response);
        download.download = `${fileName.replace(/\.xlsx$/i, "")}_sum.xlsx`;
        download.classList.remove("d-none");
        download.click();
    } catch (error) {
        updateProgress(progress.value, "Xử lý chưa hoàn tất.");
        errorMessage.textContent = error.message;
        errorMessage.classList.remove("d-none");
    } finally {
        polling.abort();
        clearTimeout(pollTimer);
        submit.disabled = false;
    }
});
