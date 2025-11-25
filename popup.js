// popup.js

document.getElementById('translateBtn').addEventListener('click', async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    if (tab) {
        document.getElementById('status').textContent = "Translating...";
        try {
            const response = await chrome.tabs.sendMessage(tab.id, { action: "startTranslation" });
            if (response && response.status) {
                document.getElementById('status').textContent = "Done!";
            } else {
                document.getElementById('status').textContent = "Error: No response";
            }
        } catch (err) {
            document.getElementById('status').textContent = "Error: " + err.message;
            // If content script is not loaded (e.g. restricted page or extension just installed), we might need to inject it programmatically or tell user to refresh.
            if (err.message.includes("Receiving end does not exist")) {
                document.getElementById('status').textContent = "Please refresh the page.";
            }
        }
    }
});
