/**
 * FormForge - Google Form Schema Parser
 * Extracts form metadata, entry IDs, question items, options, and tokens.
 */

/**
 * Extract balanced JSON array starting right after `var FB_PUBLIC_LOAD_DATA_ = `
 */
function extractFbPublicLoadData(html) {
  const scriptMarker = 'var FB_PUBLIC_LOAD_DATA_ = ';
  const startIdx = html.indexOf(scriptMarker);
  if (startIdx === -1) return null;

  const afterMarker = html.slice(startIdx + scriptMarker.length).trimStart();
  if (!afterMarker.startsWith('[')) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;
  let endPos = -1;

  for (let i = 0; i < afterMarker.length; i++) {
    const ch = afterMarker[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\' && inString) {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (!inString) {
      if (ch === '[') depth++;
      else if (ch === ']') {
        depth--;
        if (depth === 0) {
          endPos = i + 1;
          break;
        }
      }
    }
  }

  if (endPos === -1) return null;
  const jsonStr = afterMarker.slice(0, endPos);
  try {
    return JSON.parse(jsonStr);
  } catch (err) {
    console.warn('Lỗi parse FB_PUBLIC_LOAD_DATA_:', err.message);
    return null;
  }
}

export async function parseGoogleForm(rawUrl) {
  let url = rawUrl.trim();

  // If user passed edit link or response link, normalize to viewform if possible
  if (url.includes('/edit')) {
    // Keep it or convert to viewform, but fetch works on both if permissions allow
    url = url.replace(/\/edit.*$/, '/viewform');
  }

  const userAgents = [
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36'
  ];

  const response = await fetch(url, {
    headers: {
      'User-Agent': userAgents[0],
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'vi,en-US;q=0.9,en;q=0.8'
    },
    redirect: 'follow'
  });

  if (!response.ok) {
    throw new Error(`Không thể tải trang Google Form (HTTP ${response.status}: ${response.statusText})`);
  }

  const html = await response.text();
  const finalUrl = response.url;

  // Extract Form ID
  let formId = '';
  const idMatch = finalUrl.match(/\/forms\/d\/(?:e\/)?([a-zA-Z0-9_-]+)/);
  if (idMatch) {
    formId = idMatch[1];
  }

  // Check if form requires login (redirect, HTML banner, or FB_PUBLIC_LOAD_DATA_ flags)
  let requiresLogin =
    html.includes('accounts.google.com/ServiceLogin') ||
    html.includes('Bắt buộc phải đăng nhập') ||
    html.includes('Sign in to your Google Account');
  let requiresLoginReason = '';

  // Extract FB_PUBLIC_LOAD_DATA_ safely via balanced JSON scan
  const rawData = extractFbPublicLoadData(html);

  const formSettings =
    rawData && Array.isArray(rawData[1]) && Array.isArray(rawData[1][10])
      ? rawData[1][10]
      : null;
  const isVerifiedEmail = Boolean(formSettings && formSettings[6] === 2);
  const collectsEmail = !isVerifiedEmail &&
    Boolean(
      (formSettings && formSettings[6] === 3) ||
      /<input\b[^>]*\sname\s*=\s*["']emailAddress["']/i.test(html)
    );
  const isLimitOne = Boolean(formSettings && formSettings[0] === 1);

  if (isVerifiedEmail || isLimitOne) {
    requiresLogin = true;
    if (isVerifiedEmail && isLimitOne) {
      requiresLoginReason = 'Đang bật "Thu thập email: Đã xác minh" & "Giới hạn 1 câu trả lời"';
    } else if (isVerifiedEmail) {
      requiresLoginReason = 'Đang bật "Thu thập địa chỉ email: Đã xác minh (Verified)"';
    } else {
      requiresLoginReason = 'Đang bật "Giới hạn ở 1 câu trả lời"';
    }
  } else if (requiresLogin) {
    requiresLoginReason = 'Google Form yêu cầu đăng nhập tài khoản Google';
  }

  // Extract fbzx token (anti-replay token)
  let fbzx = null;
  const fbzxMatch = html.match(/name="fbzx"\s+value="([^"]+)"/) || html.match(/data-fbzx="([^"]+)"/);
  if (fbzxMatch) {
    fbzx = fbzxMatch[1];
  }

  // Extract form title
  let title = 'Google Form';
  const titleTagMatch = html.match(/<meta property="og:title" content="([^"]+)"/) || html.match(/<title>([^<]+)<\/title>/);
  if (titleTagMatch) {
    title = titleTagMatch[1].replace(/ - Google Biểu mẫu| - Google Forms/, '').trim();
  }

  // Extract description
  let description = '';
  const descMatch = html.match(/<meta property="og:description" content="([^"]+)"/);
  if (descMatch) {
    description = descMatch[1].trim();
  }

  // Extract FB_PUBLIC_LOAD_DATA_ safely via balanced JSON scan (already parsed above)

  const questions = [];
  let hasBranching = false;
  let seenInitialPageBreak = false;
  let formAction = `https://docs.google.com/forms/d/e/${formId}/formResponse`;

  // Check if there is an explicit form action
  const formActionMatch = html.match(/<form[^>]+action="([^"]+)"/);
  if (formActionMatch) {
    formAction = formActionMatch[1];
  }

  let currentSectionIndex = 0;
  let currentSectionTitle = 'Phần 1: Khởi đầu';
  const sections = [{ index: 0, id: null, title: currentSectionTitle, description: '', questionCount: 0 }];

  if (rawData && Array.isArray(rawData[1]) && Array.isArray(rawData[1][1])) {
    const rawItems = rawData[1][1];

    for (const item of rawItems) {
      if (!Array.isArray(item)) continue;

      const itemId = item[0];
      const qTitle = item[1] || 'Câu hỏi không tiêu đề';
      const qDesc = item[2] || '';
      const typeCode = item[3];
      const payloadMeta = item[4];

      // Type 6 is Section Title / Description block (Tiêu đề mục)
      if (typeCode === 6) {
        if (
          currentSectionIndex === 0 &&
          (sections[0].title === 'Phần 1: Khởi đầu' || sections[0].title === 'Mục không có tiêu đề') &&
          qTitle
        ) {
          sections[0].title = qTitle;
          currentSectionTitle = qTitle;
        }
        continue;
      }

      // Type 8 is Section Header / Page Break (Thêm phần mới / Ngắt trang)
      if (typeCode === 8) {
        const isInitialPageBreak =
          !seenInitialPageBreak &&
          currentSectionIndex === 0 &&
          questions.length === 0 &&
          sections[0].questionCount === 0;

        if (isInitialPageBreak) {
          seenInitialPageBreak = true;
          sections[0].id = itemId ?? null;
          sections[0].title = qTitle || sections[0].title;
          sections[0].description = qDesc || sections[0].description;
          currentSectionTitle = sections[0].title;
        } else {
          currentSectionIndex++;
          currentSectionTitle = qTitle || `Phần ${currentSectionIndex + 1}`;
          sections.push({
            index: currentSectionIndex,
            id: itemId,
            title: currentSectionTitle,
            description: qDesc,
            questionCount: 0
          });
        }
        continue;
      }

      if (!Array.isArray(payloadMeta) || payloadMeta.length === 0) continue;

      // Handle Type 7: GRID (Multiple Choice Grid or Checkbox Grid)
      if (typeCode === 7) {
        let colOptions = [];
        if (payloadMeta[0] && Array.isArray(payloadMeta[0][1])) {
          colOptions = payloadMeta[0][1].map(opt => Array.isArray(opt) ? opt[0] : opt).filter(Boolean);
        }
        if (colOptions.length === 0) {
          colOptions = ['1', '2', '3', '4', '5'];
        }

        for (let r = 0; r < payloadMeta.length; r++) {
          const rowMeta = payloadMeta[r];
          if (!rowMeta) continue;
          const entryId = rowMeta[0];
          const isRequired = Boolean(rowMeta[2] === 1);
          const isCheckboxGrid = Array.isArray(rowMeta[11]) && rowMeta[11][0] === 1;
          let rowLabel = '';
          if (Array.isArray(rowMeta[3]) && rowMeta[3].length > 0) {
            rowLabel = rowMeta[3][0] || '';
          }
          const fullTitle = rowLabel ? `${qTitle} [${rowLabel}]` : `${qTitle} (Hàng ${r + 1})`;

          if (entryId) {
            sections[currentSectionIndex].questionCount++;
            questions.push({
              id: `${itemId}_${r}`,
              entryId: `entry.${entryId}`,
              rawEntryId: entryId,
              title: fullTitle,
              description: qDesc,
              type: isCheckboxGrid ? 'CHECKBOX' : 'SCALE_LIKERT',
              typeCode: 7,
              sectionIndex: currentSectionIndex,
              sectionTitle: currentSectionTitle,
              isRequired,
              options: colOptions
            });
          }
        }
        continue;
      }

      const firstMeta = payloadMeta[0];
      const entryId = firstMeta ? firstMeta[0] : null;
      const isRequired = Boolean(firstMeta && firstMeta[2] === 1);

      let questionType = 'TEXT';
      let options = [];
      let branching = null;

      switch (typeCode) {
        case 0:
          questionType = 'SHORT_TEXT';
          break;
        case 1:
          questionType = 'PARAGRAPH';
          break;
        case 2:
          questionType = 'RADIO';
          if (Array.isArray(firstMeta && firstMeta[1])) {
            const optionMeta = firstMeta[1];
            options = optionMeta.map(opt => Array.isArray(opt) ? opt[0] : opt).filter(Boolean);
            for (const opt of optionMeta) {
              if (Array.isArray(opt) && opt[0] && typeof opt[2] === 'number' && !Number.isNaN(opt[2])) {
                if (!branching) branching = {};
                branching[opt[0]] = opt[2];
              }
            }
          }
          break;
        case 3:
          questionType = 'DROPDOWN';
          if (Array.isArray(firstMeta && firstMeta[1])) {
            const optionMeta = firstMeta[1];
            options = optionMeta.map(opt => Array.isArray(opt) ? opt[0] : opt).filter(Boolean);
            for (const opt of optionMeta) {
              if (Array.isArray(opt) && opt[0] && typeof opt[2] === 'number' && !Number.isNaN(opt[2])) {
                if (!branching) branching = {};
                branching[opt[0]] = opt[2];
              }
            }
          }
          break;
        case 4:
          questionType = 'CHECKBOX';
          if (Array.isArray(firstMeta[1])) {
            options = firstMeta[1].map(opt => Array.isArray(opt) ? opt[0] : opt).filter(Boolean);
          }
          break;
        case 5:
          questionType = 'SCALE_LIKERT';
          if (Array.isArray(firstMeta[3])) {
            const min = firstMeta[3][0] !== undefined ? firstMeta[3][0] : 1;
            const max = firstMeta[3][1] !== undefined ? firstMeta[3][1] : 5;
            for (let i = min; i <= max; i++) {
              options.push(String(i));
            }
          } else {
            options = ['1', '2', '3', '4', '5'];
          }
          break;
        case 9:
          questionType = 'DATE';
          break;
        case 10:
          questionType = 'TIME';
          break;
        default:
          questionType = `OTHER_${typeCode}`;
      }

      if (branching && Object.keys(branching).length > 0) {
        hasBranching = true;
      }

      if (entryId) {
        sections[currentSectionIndex].questionCount++;
        const question = {
          id: itemId,
          entryId: `entry.${entryId}`,
          rawEntryId: entryId,
          title: qTitle,
          description: qDesc,
          type: questionType,
          typeCode,
          sectionIndex: currentSectionIndex,
          sectionTitle: currentSectionTitle,
          isRequired,
          options
        };
        if (
          [2, 3, 4].includes(typeCode) &&
          Array.isArray(firstMeta && firstMeta[1]) &&
          firstMeta[1].some(opt => Array.isArray(opt) && opt[4] === 1)
        ) {
          question.hasOtherOption = true;
        }
        if (branching && Object.keys(branching).length > 0) {
          question.branching = branching;
        }
        questions.push(question);
      }
    }
  }

  const pageCount = sections.length;
  // Multi-section Google Form requires pageHistory sequence: "0,1" for 2 pages, "0,1,2" for 3 pages, etc.
  const pageHistory = Array.from({ length: pageCount }, (_, i) => i).join(',');

  return {
    success: true,
    url: finalUrl,
    formId,
    formAction,
    title,
    description,
    fbzx,
    requiresLogin,
    requiresLoginReason,
    collectsEmail,
    pageCount,
    pageHistory,
    hasBranching,
    sections,
    questionCount: questions.length,
    questions
  };
}
