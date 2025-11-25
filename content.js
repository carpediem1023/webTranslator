// content.js

console.log("Immersive Translate: Content script loaded (Reddit Home Fix)");

// --- Common Utilities ---

function isChinese(text) {
  const chineseMatches = text.match(/[\u4e00-\u9fa5]/g);
  if (!chineseMatches) return false;
  return (chineseMatches.length / text.length) > 0.5;
}

function isVisible(element) {
  return element.checkVisibility ? element.checkVisibility() : (element.offsetWidth > 0 || element.offsetHeight > 0);
}

// --- Strategy 1: General Websites (Original) ---

const GENERAL_BLOCK_TAGS = new Set([
  'P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'BLOCKQUOTE', 'TD', 'TH', 'DIV',
  'SECTION', 'ARTICLE', 'MAIN', 'HEADER', 'DD', 'DT', 'FIGCAP', 'ABBR', 'ADDRESS'
]);

const GENERAL_IGNORE_TAGS = new Set([
  'SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'INPUT', 'SELECT', 'PRE', 'CODE', 'SVG', 'PATH', 'IMG', 'META', 'LINK',
  'ASIDE', 'FOOTER', 'IFRAME', 'NAV', 'BUTTON', 'LABEL'
]);

const IGNORE_KEYWORDS = ['sidebar', 'widget', 'comment', 'footer', 'nav', 'menu', 'extra', 'related', 'banner', 'promo', 'ad-'];

function isIgnoredGeneral(node) {
  let current = node;
  while (current && current !== document.body) {
    if (GENERAL_IGNORE_TAGS.has(current.tagName)) return true;
    if (current.nodeType === Node.ELEMENT_NODE) {
      const id = current.id ? current.id.toLowerCase() : '';
      const className = current.className && typeof current.className === 'string' ? current.className.toLowerCase() : '';
      if (IGNORE_KEYWORDS.some(kw => id.includes(kw) || className.includes(kw))) return true;
    }
    if (current.classList && current.classList.contains('immersive-translate-target')) return true;
    if (current.isContentEditable) return true;
    current = current.parentElement;
  }
  return false;
}

function hasBlockChildrenGeneral(element) {
  return Array.from(element.children).some(child => GENERAL_BLOCK_TAGS.has(child.tagName));
}

function getOriginalBlocks() {
  console.log("Using TreeWalker Strategy for General Website...");
  const blocksMap = new Map();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) => {
      if (!node.textContent.trim()) return NodeFilter.FILTER_REJECT;
      if (isIgnoredGeneral(node.parentElement)) return NodeFilter.FILTER_REJECT;
      if (!isVisible(node.parentElement)) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    }
  });

  let currentNode;
  while (currentNode = walker.nextNode()) {
    let blockParent = null;
    let tempParent = currentNode.parentElement;
    while (tempParent && tempParent !== document.body) {
      if (GENERAL_BLOCK_TAGS.has(tempParent.tagName)) {
        blockParent = tempParent;
        break;
      }
      tempParent = tempParent.parentElement;
    }
    if (!blockParent) blockParent = currentNode.parentElement;

    let anchor = blockParent;
    if (blockParent.nodeType === Node.ELEMENT_NODE && hasBlockChildrenGeneral(blockParent)) {
        let child = currentNode;
        while (child.parentElement && child.parentElement !== blockParent) {
            child = child.parentElement;
        }
        anchor = child;
    }

    if (!blocksMap.has(anchor)) blocksMap.set(anchor, []);
    blocksMap.get(anchor).push(currentNode.textContent);
  }

  const tasks = [];
  for (const [node, textParts] of blocksMap.entries()) {
    const fullText = textParts.join('').trim();
    if (fullText.length < 2) continue;
    if (node.nodeType === Node.ELEMENT_NODE && node.dataset && node.dataset.immersiveTranslated) continue;
    const next = node.nextSibling;
    if (next && next.nodeType === Node.ELEMENT_NODE && next.classList.contains('immersive-translate-target')) continue;
    if (isChinese(fullText)) continue;
    if (!isNaN(fullText)) continue;
    tasks.push({ element: node, text: fullText });
  }
  return tasks;
}

// --- Strategy 2: Reddit Logic (Feature-Based Context Detection) ---

const REDDIT_IGNORE_TAGS = new Set([
  'SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'INPUT', 'SELECT', 'PRE', 'CODE', 'SVG', 'PATH', 'IMG', 'META', 'LINK',
  'ASIDE', 'NAV', 'HEADER', 'FOOTER', 'SHREDDIT-AD-POST', 'FACEPLATE-TRACKER', 'TIME', 'FACEPLATE-TIMEAGO',
  'BUTTON', 'LABEL', 'FACEPLATE-NUMBER'
]);

function isIgnoredReddit(node) {
  let current = node;
  while (current && current !== document.body) {
    if (REDDIT_IGNORE_TAGS.has(current.tagName)) return true;
    if (current.id && (current.id.includes('sidebar') || current.id.includes('right-col'))) return true;
    if (current.classList && current.classList.contains('immersive-translate-target')) return true;
    if (current.isContentEditable) return true;
    current = current.parentElement;
  }
  return false;
}

// Helper: Determine if a specific element is a "Title Container" in Reddit's DOM
function isRedditTitle(element) {
    if (!element) return false;
    const tagName = element.tagName;
    
    // 1. Standard Headers
    if (/^H[1-6]$/.test(tagName)) return true;
    
    // 2. Reddit Slot Attribute (The key for the Home Page)
    if (element.getAttribute('slot') === 'title') return true;
    
    // 3. ID Convention
    if (element.id && element.id.includes('post-title')) return true;
    
    return false;
}

// Helper: Determine if a specific element is a "Content Body" in Reddit's DOM
function isRedditContent(element) {
    if (!element) return false;
    const tagName = element.tagName;
    
    // 1. Standard Paragraph
    if (tagName === 'P') return true;
    
    // 2. Reddit Slot Attribute
    if (element.getAttribute('slot') === 'text-body') return true;
    
    // 3. Rich Text JSON containers (sometimes used) - skip for now, focus on visible text
    
    return false;
}

function getRedditBlocks() {
  console.log("Using TreeWalker Strategy for Reddit (Feature Detection)...");
  
  const rootElement = document.querySelector('main') || document.querySelector('#main-content') || document.body;
  const blocksMap = new Map();
  
  const walker = document.createTreeWalker(rootElement, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) => {
      // Basic noise filter
      if (!node.textContent.trim()) return NodeFilter.FILTER_REJECT;
      if (isIgnoredReddit(node.parentElement)) return NodeFilter.FILTER_REJECT;
      if (!isVisible(node.parentElement)) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    }
  });

  let currentNode;
  while (currentNode = walker.nextNode()) {
    let anchor = null;
    let curr = currentNode.parentElement;
    let foundContext = false;
    
    // --- Context Walking ---
    // Walk up the DOM to see if this text belongs to a Title or Content block.
    // We stop at standard boundaries.
    
    while (curr && curr !== document.body) {
        
        // 1. Check for Title Context
        if (isRedditTitle(curr)) {
            anchor = curr;
            foundContext = true;
            break;
        }
        
        // 2. Check for Content Context
        if (isRedditContent(curr)) {
            anchor = curr;
            foundContext = true;
            break;
        }
        
        // Boundaries to stop walking up
        if (['ARTICLE', 'SECTION', 'LI', 'SHREDDIT-POST', 'DIV'].includes(curr.tagName)) {
            // Special check for DIV:
            // If it's a generic DIV without special Reddit attributes, we might stop here
            // to prevent merging unrelated text.
            // But we give it one chance: checks if it has 'slot' attribute.
            if (curr.hasAttribute('slot')) {
                // If it has a slot we don't recognize (e.g. 'credit-bar'), we stop and ignore.
                if (curr.getAttribute('slot') !== 'title' && curr.getAttribute('slot') !== 'text-body') {
                    break; 
                }
            } else {
                // It's a plain DIV. If we haven't found a specific H tag or P tag yet,
                // we pause here. We treat this DIV as a potential anchor only if it looks like text.
                break;
            }
        }
        
        curr = curr.parentElement;
    }

    // --- Fallback & Filtering ---
    
    if (!foundContext) {
        // If we didn't find a strict Title or Content parent, we fall back to the direct parent.
        // BUT, to solve "scattered translation" (零散翻译), we apply strict rules:
        
        const directParent = currentNode.parentElement;
        const textLen = currentNode.textContent.trim().length;
        
        // Rule 1: If it's short and not in a P/H tag, ignore it. (Filters buttons, metadata, flairs)
        if (textLen < 30) continue; 
        
        // Rule 2: If it's a DIV, ensure it doesn't contain block children (Leaf Block)
        if (directParent.tagName === 'DIV' || directParent.tagName === 'SPAN') {
             anchor = directParent;
        }
    }

    if (anchor) {
        if (!blocksMap.has(anchor)) blocksMap.set(anchor, []);
        blocksMap.get(anchor).push(currentNode.textContent);
    }
  }

  const tasks = [];
  for (const [node, textParts] of blocksMap.entries()) {
    const fullText = textParts.join('').trim();
    
    // Final Length Filter for safety
    if (fullText.length < 2) continue;

    if (node.nodeType === Node.ELEMENT_NODE && node.dataset && node.dataset.immersiveTranslated) continue;
    
    // Check next sibling
    const next = node.nextSibling;
    if (next && next.nodeType === Node.ELEMENT_NODE && next.classList.contains('immersive-translate-target')) continue;

    if (isChinese(fullText)) continue;
    if (!isNaN(fullText)) continue;

    tasks.push({ element: node, text: fullText });
  }
  return tasks;
}

// --- Strategy 3: Twitter/X Logic ---

function getTwitterBlocks() {
  const blocks = [];
  const tweetTexts = document.querySelectorAll('[data-testid="tweetText"]');
  tweetTexts.forEach(element => {
    if (element.dataset.immersiveTranslated) return;
    const text = element.innerText.trim();
    if (text && !isChinese(text)) {
      blocks.push({ element: element, text: text, type: 'element' });
    }
  });
  return blocks;
}

// --- Main Dispatcher ---

function getTranslatableBlocks() {
  const hostname = window.location.hostname;
  if (hostname.includes('reddit.com')) {
    return getRedditBlocks();
  } else if (hostname.includes('twitter.com') || hostname.includes('x.com')) {
    return getTwitterBlocks();
  } else {
    return getOriginalBlocks();
  }
}

// --- Injection Logic ---

function injectTranslationBlock(originalNode, translatedText) {
  if (!originalNode) return;
  if (originalNode.nodeType === Node.ELEMENT_NODE && originalNode.dataset && originalNode.dataset.immersiveTranslated) return;
  const nextSibling = originalNode.nextSibling;
  if (nextSibling && nextSibling.nodeType === Node.ELEMENT_NODE && nextSibling.classList.contains('immersive-translate-target')) return;

  if (originalNode.nodeType === Node.ELEMENT_NODE) {
      originalNode.dataset.immersiveTranslated = "true";
  }

  const translationContainer = document.createElement('div');
  translationContainer.className = 'immersive-translate-target';
  translationContainer.innerText = translatedText;

  if (originalNode.nodeType === Node.ELEMENT_NODE) {
    const computedStyle = window.getComputedStyle(originalNode);
    translationContainer.style.textAlign = computedStyle.textAlign;
  }

  if (originalNode.parentNode) {
    originalNode.parentNode.insertBefore(translationContainer, originalNode.nextSibling);
  }
}

async function translatePage() {
  const blocks = getTranslatableBlocks();
  console.log(`Found ${blocks.length} translatable blocks`);

  const blocksToTranslate = blocks.slice(0, 800);
  const CHUNK_SIZE = 5; 

  for (let i = 0; i < blocksToTranslate.length; i += CHUNK_SIZE) {
    const chunk = blocksToTranslate.slice(i, i + CHUNK_SIZE);

    await Promise.allSettled(chunk.map(async (block) => {
      try {
        const response = await chrome.runtime.sendMessage({
          action: "translate",
          text: block.text
        });
        if (response && response.translatedText && !response.translatedText.startsWith("[Error")) {
          injectTranslationBlock(block.element, response.translatedText);
        }
      } catch (err) {
        console.error("Translation error:", err);
      }
    }));
    
    await new Promise(r => setTimeout(r, 50));
  }
}

// --- UI ---

function createFAB() {
  if (document.getElementById('immersive-translate-fab')) return;
  const fab = document.createElement('div');
  fab.id = 'immersive-translate-fab';
  fab.className = 'immersive-translate-fab';
  fab.title = 'Translate Page';
  fab.innerHTML = `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="white" width="24px" height="24px">
      <text x="50%" y="55%" text-anchor="middle" dy=".3em" font-size="20" font-weight="bold" font-family="sans-serif" fill="white">译</text>
    </svg>
  `;
  let isDragging = false;
  fab.addEventListener('mousedown', () => isDragging = false);
  fab.addEventListener('mousemove', () => isDragging = true);
  fab.addEventListener('click', () => { if (!isDragging) translatePage(); });
  document.body.appendChild(fab);
}

createFAB();

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "startTranslation") {
    translatePage();
    sendResponse({ status: "Translation started" });
  }
  return true;
});