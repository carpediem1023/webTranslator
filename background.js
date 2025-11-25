// background.js

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "translate") {
        const originalText = request.text;
        const targetLang = 'zh-CN'; // Default to Chinese

        // Use the free Google Translate API endpoint
        const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${targetLang}&dt=t&q=${encodeURIComponent(originalText)}`;

        fetch(url)
            .then(response => response.json())
            .then(data => {
                // The API returns a nested array structure.
                // data[0] contains the translation segments.
                // data[0][0][0] is the translated text of the first segment.
                if (data && data[0]) {
                    let translatedText = '';
                    data[0].forEach(segment => {
                        if (segment[0]) translatedText += segment[0];
                    });
                    sendResponse({ translatedText: translatedText });
                } else {
                    sendResponse({ translatedText: "[Error: No translation found]" });
                }
            })
            .catch(error => {
                console.error("Translation API error:", error);
                sendResponse({ translatedText: "[Error: Network/API]" });
            });

        return true; // Keep the message channel open for async response
    }
});

chrome.commands.onCommand.addListener((command) => {
    if (command === "toggle_translation") {
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            if (tabs.length > 0) {
                chrome.tabs.sendMessage(tabs[0].id, { action: "startTranslation" });
            }
        });
    }
});
