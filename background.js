// declarativeNetRequest 동적 규칙 + SOOP 로그인 쿠키 주입
//  규칙1) 유튜브 153/152 — youtube sub_frame 요청에 Referer set
//  규칙2) 트위치/SOOP 프레임 차단 해제 — 응답 X-Frame-Options/CSP 제거
//  규칙3) SOOP HLS 요청에 Referer/Origin 지정
//  규칙4) SOOP HLS 요청에 로그인 쿠키 주입(SameSite 우회) → 고화질 인증
async function setupRules() {
  const ref = "https://" + chrome.runtime.id;
  try {
    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: [1, 2, 3],
      addRules: [
        {
          id: 1,
          priority: 1,
          condition: {
            initiatorDomains: [chrome.runtime.id],
            requestDomains: ["www.youtube.com", "www.youtube-nocookie.com"],
            resourceTypes: ["sub_frame"]
          },
          action: {
            type: "modifyHeaders",
            requestHeaders: [{ header: "referer", operation: "set", value: ref }]
          }
        },
        {
          id: 2,
          priority: 1,
          condition: {
            initiatorDomains: [chrome.runtime.id],
            requestDomains: ["player.twitch.tv", "embed.twitch.tv", "play.sooplive.co.kr", "sooplive.co.kr", "play.sooplive.com", "sooplive.com"],
            resourceTypes: ["sub_frame"]
          },
          action: {
            type: "modifyHeaders",
            responseHeaders: [
              { header: "x-frame-options", operation: "remove" },
              { header: "content-security-policy", operation: "remove" },
              { header: "content-security-policy-report-only", operation: "remove" }
            ]
          }
        },
        {
          id: 3,
          priority: 1,
          condition: {
            initiatorDomains: [chrome.runtime.id],
            requestDomains: ["sooplive.com", "sooplive.co.kr"],
            resourceTypes: ["xmlhttprequest", "media", "other"]
          },
          action: {
            type: "modifyHeaders",
            requestHeaders: [
              { header: "referer", operation: "set", value: "https://play.sooplive.com/" },
              { header: "origin", operation: "set", value: "https://play.sooplive.com" }
            ]
          }
        }
      ]
    });
  } catch (e) {
    console.error("[MultiPiP] 규칙 설정 실패:", e);
  }
  updateSoopCookieRule();
}

// SOOP 로그인 쿠키를 읽어 요청 헤더에 직접 실어줌(확장은 cross-site라 SameSite 쿠키가 안 붙는 문제 우회)
async function updateSoopCookieRule() {
  try {
    const jars = await Promise.all([
      chrome.cookies.getAll({ domain: "sooplive.com" }),
      chrome.cookies.getAll({ domain: "sooplive.co.kr" })
    ]);
    const seen = {}, parts = [];
    jars[0].concat(jars[1]).forEach(function (c) {
      if (!seen[c.name]) { seen[c.name] = 1; parts.push(c.name + "=" + c.value); }
    });
    const cookieStr = parts.join("; ");
    const addRules = cookieStr ? [{
      id: 4,
      priority: 2,
      condition: {
        initiatorDomains: [chrome.runtime.id],
        requestDomains: ["sooplive.com", "sooplive.co.kr"],
        resourceTypes: ["xmlhttprequest", "media", "other"]
      },
      action: {
        type: "modifyHeaders",
        requestHeaders: [{ header: "cookie", operation: "set", value: cookieStr }]
      }
    }] : [];
    await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: [4], addRules });
  } catch (e) {
    console.error("[MultiPiP] SOOP 쿠키 규칙 실패:", e);
  }
}

chrome.runtime.onInstalled.addListener(setupRules);
chrome.runtime.onStartup.addListener(setupRules);

// SOOP 쿠키가 바뀌면(로그인/로그아웃) 규칙 갱신
if (chrome.cookies && chrome.cookies.onChanged) {
  let t = null;
  chrome.cookies.onChanged.addListener(function (info) {
    const d = (info && info.cookie && info.cookie.domain) || "";
    if (d.indexOf("sooplive") >= 0) { clearTimeout(t); t = setTimeout(updateSoopCookieRule, 1000); }
  });
}

// 아이콘 클릭 → 멀티뷰 탭이 있으면 거기에 추가, 없으면 새로 연다.
chrome.action.onClicked.addListener(async (tab) => {
  const src = (tab && tab.url && /^https?:\/\//.test(tab.url)) ? tab.url : null;
  const gridUrl = chrome.runtime.getURL("grid.html");
  let existing = null;
  try {
    const all = await chrome.tabs.query({});
    existing = all.find((t) => t.url && t.url.indexOf(gridUrl) === 0);
  } catch (e) {}

  if (existing) {
    try { await chrome.tabs.update(existing.id, { active: true }); } catch (e) {}
    try { await chrome.windows.update(existing.windowId, { focused: true }); } catch (e) {}
    if (src) {
      try { await chrome.tabs.sendMessage(existing.id, { type: "MULTIPIP_ADD", src }); } catch (e) {}
    }
  } else {
    chrome.tabs.create({ url: gridUrl + (src ? "?src=" + encodeURIComponent(src) : "") });
  }
});
