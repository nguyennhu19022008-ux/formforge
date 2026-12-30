/**
 * FormForge - Synthetic Data & Response Generator (V2 Enhanced)
 * Supports Multi-Factor Structural Covariance (SPSS/SEM), Reverse Coding, and CSV Import.
 */

const SAMPLE_FEEDBACK_TEXTS = [
  'Dịch vụ rất tốt và nhân viên tư vấn nhiệt tình.',
  'Giao diện trực quan, dễ thao tác, tôi hài lòng.',
  'Cần cải thiện thêm thời gian phản hồi vào buổi tối.',
  'Chất lượng sản phẩm tương đối tốt, đúng như kỳ vọng.',
  'Mong hệ thống cập nhật thêm nhiều tính năng mới.',
  'Tôi cảm thấy mức giá hiện tại khá hợp lý.',
  'Trải nghiệm sử dụng nhìn chung mượt mà và ổn định.',
  'Nên bổ sung tài liệu hướng dẫn chi tiết hơn cho người mới.'
];

/**
 * Standard Box-Muller transform for generating normally distributed values
 */
function randomGaussian(mean = 0, stdev = 1) {
  let u1 = 1 - Math.random();
  let u2 = 1 - Math.random();
  let randStdNormal = Math.sqrt(-2.0 * Math.log(u1)) * Math.sin(2.0 * Math.PI * u2);
  return mean + stdev * randStdNormal;
}

/**
 * Weighted random choice from options
 */
function pickWeighted(options, weights) {
  if (!options || options.length === 0) return '';
  if (!weights || weights.length !== options.length) {
    return options[Math.floor(Math.random() * options.length)];
  }

  const totalWeight = weights.reduce((sum, w) => sum + (Number(w) || 0), 0);
  if (totalWeight <= 0) return options[0];

  let threshold = Math.random() * totalWeight;
  let running = 0;

  for (let i = 0; i < options.length; i++) {
    running += Number(weights[i]) || 0;
    if (threshold <= running) {
      return options[i];
    }
  }

  return options[options.length - 1];
}

/**
 * Generate a single response payload for all questions with Multi-Factor Covariance
 */
export function generateSingleResponse(questions, config = {}) {
  const payload = {};
  const readableRow = {};
  let stopAfterSection = null;
  let jumpToSectionIdx = null;
  let currentSectionIdx = 0;
  const visitedPages = new Set([0]);

  const {
    mode = 'covariance',
    weights = {},
    constructs = {},       // e.g. { "F1": ["entry.101", "entry.102"], "F2": ["entry.103"] }
    reverseItems = [],     // list of entryIds that are reverse-coded
    sections = [],
    collectsEmail = false
  } = config;
  const sectionIdToIndex = new Map(
    sections.filter(sec => sec && sec.id != null).map(sec => [Number(sec.id), sec.index])
  );

  // 1. Generate latent factor scores for constructs
  // Factor F_k ~ N(0, 1)
  const factorScores = {
    _general: randomGaussian(0, 1)
  };

  const constructKeys = Object.keys(constructs);
  constructKeys.forEach(cName => {
    // Each factor has its own latent score, slightly correlated with general factor
    factorScores[cName] = 0.6 * factorScores._general + 0.8 * randomGaussian(0, 1);
  });

  // Map each entryId to its construct
  const entryToConstruct = {};
  for (const [cName, entryList] of Object.entries(constructs)) {
    if (Array.isArray(entryList)) {
      entryList.forEach(eId => {
        entryToConstruct[eId] = cName;
      });
    }
  }

  for (const q of questions) {
    const qSecIdx = q.sectionIndex || 0;
    if (stopAfterSection !== null && qSecIdx > stopAfterSection) continue;
    // Apply forward jump only after finishing questions on the current section
    if (qSecIdx > currentSectionIdx && jumpToSectionIdx !== null) {
      if (qSecIdx < jumpToSectionIdx) continue;
      currentSectionIdx = jumpToSectionIdx;
      jumpToSectionIdx = null;
    }
    for (; currentSectionIdx < qSecIdx; currentSectionIdx++) {
      visitedPages.add(currentSectionIdx);
    }
    visitedPages.add(qSecIdx);
    if (q.isSection) continue;

    const entryKey = q.entryId;
    let chosenVal = '';
    const customWeight = weights[entryKey] || null;
    const isReverse = reverseItems.includes(entryKey);

    switch (q.type) {
      case 'RADIO':
      case 'DROPDOWN': {
        const eligibleOptions = !customWeight && q.branching && Array.isArray(q.options)
          ? q.options.filter(opt => q.branching[opt] !== -3)
          : [];
        chosenVal = pickWeighted(eligibleOptions.length > 0 ? eligibleOptions : q.options, customWeight);
        break;
      }

      case 'CHECKBOX':
        if (q.options.length > 0) {
          if (customWeight && Array.isArray(customWeight) && customWeight.length === q.options.length) {
            const selected = [];
            q.options.forEach((opt, oIdx) => {
              const rawW = customWeight[oIdx];
              const weightVal = (rawW !== undefined && rawW !== null && !Number.isNaN(Number(rawW))) ? Number(rawW) : 50;
              const prob = weightVal / 100;
              if (Math.random() < prob) {
                selected.push(opt);
              }
            });
            if (selected.length === 0) {
              const fallbackOpt = pickWeighted(q.options, customWeight);
              selected.push(fallbackOpt || q.options[0]);
            }
            chosenVal = selected;
          } else {
            const countToSelect = Math.max(1, Math.floor(Math.random() * Math.min(3, q.options.length)));
            const shuffled = [...q.options].sort(() => 0.5 - Math.random());
            chosenVal = shuffled.slice(0, countToSelect);
          }
        }
        break;

      case 'SCALE_LIKERT': {
        const opts = Array.isArray(q.options) ? q.options : [];
        const isNumericScale = opts.length > 0 && opts.every(o => String(o).trim() !== '' && !Number.isNaN(Number(o)));
        const minScale = isNumericScale ? Math.min(...opts.map(Number)) : 1;
        const maxScale = isNumericScale ? Math.max(...opts.map(Number)) : opts.length;

        if (mode === 'covariance' && maxScale > minScale) {
          // Identify construct
          const cName = entryToConstruct[entryKey] || '_general';
          const factorVal = factorScores[cName] !== undefined ? factorScores[cName] : factorScores._general;

          // Scale latent model proportionally to any Likert range (e.g., 1-5, 1-7, 0-10, or label scales)
          const scaleSpan = (maxScale - minScale) / 4;
          const baseMean = minScale + (maxScale - minScale) * 0.7125;
          const factorLoading = (0.72 + (Math.random() * 0.15)) * scaleSpan;
          const rawScore = baseMean + (factorLoading * factorVal) + randomGaussian(0, 0.38 * scaleSpan);

          let score = Math.round(rawScore);
          score = Math.max(minScale, Math.min(maxScale, score));

          // Reverse coding if flagged
          if (isReverse) {
            score = isNumericScale ? maxScale + minScale - score : maxScale + 1 - score;
          }

          chosenVal = isNumericScale ? String(score) : opts[score - 1];
        } else {
          const defaultLikertWeights = opts.length === 5 ? [5, 10, 25, 35, 25] : null;
          chosenVal = pickWeighted(opts, customWeight || defaultLikertWeights);
        }
        break;
      }

      case 'SHORT_TEXT':
        chosenVal = `Khảo sát số ${Math.floor(1000 + Math.random() * 9000)}`;
        break;

      case 'PARAGRAPH':
        chosenVal = SAMPLE_FEEDBACK_TEXTS[Math.floor(Math.random() * SAMPLE_FEEDBACK_TEXTS.length)];
        break;

      case 'DATE': {
        const day = String(1 + Math.floor(Math.random() * 28)).padStart(2, '0');
        const month = String(1 + Math.floor(Math.random() * 12)).padStart(2, '0');
        chosenVal = `2026-${month}-${day}`;
        break;
      }

      case 'TIME': {
        const hour = String(8 + Math.floor(Math.random() * 12)).padStart(2, '0');
        const minute = String(Math.floor(Math.random() * 60)).padStart(2, '0');
        chosenVal = `${hour}:${minute}`;
        break;
      }

      default:
        chosenVal = q.options && q.options.length > 0 ? q.options[0] : 'N/A';
    }

    payload[entryKey] = chosenVal;
    readableRow[q.title] = Array.isArray(chosenVal) ? chosenVal.join(', ') : chosenVal;

    if (q.branching && Object.prototype.hasOwnProperty.call(q.branching, chosenVal)) {
      const dest = Number(q.branching[chosenVal]);
      const targetIdx = sectionIdToIndex.get(dest);
      if (dest === -3) {
        stopAfterSection = qSecIdx;
      } else if (dest > 0 && targetIdx !== undefined && targetIdx > qSecIdx) {
        jumpToSectionIdx = targetIdx;
      }
    }
  }

  if (stopAfterSection === null && sections.length > 0) {
    for (let idx = jumpToSectionIdx ?? currentSectionIdx; idx < sections.length; idx++) {
      visitedPages.add(idx);
    }
  }
  if (stopAfterSection !== null || (sections.length > 0 && visitedPages.size < sections.length)) {
    payload.__pageHistory = [...visitedPages].sort((a, b) => a - b).join(',');
  }
  if (collectsEmail === true) {
    payload.emailAddress = `user${Math.floor(10000 + Math.random() * 90000)}@gmail.com`;
    readableRow.Email = payload.emailAddress;
  }

  return { payload, readableRow };
}

/**
 * Generate a batch of N records
 */
export function generateBatchDataset(questions, count = 10, config = {}) {
  const batch = [];
  const matrix = [];

  for (let i = 0; i < count; i++) {
    const { payload, readableRow } = generateSingleResponse(questions, config);
    batch.push(payload);
    matrix.push({
      _id: i + 1,
      ...readableRow
    });
  }

  return {
    count,
    batch,
    matrix
  };
}

/**
 * Export dataset matrix to CSV format
 */
export function datasetToCsv(matrix) {
  if (!matrix || matrix.length === 0) return '';
  const headers = Object.keys(matrix[0]);

  const escapeCell = val => {
    if (val === null || val === undefined) return '""';
    const str = String(val).replace(/"/g, '""');
    return `"${str}"`;
  };

  const headerRow = headers.map(escapeCell).join(',');
  const dataRows = matrix.map(row => headers.map(h => escapeCell(row[h])).join(','));

  return '\uFEFF' + [headerRow, ...dataRows].join('\r\n');
}

/**
 * Parse an imported CSV string into a dataset matrix and submission batch
 */
export function parseCsvToDataset(csvString, questions = []) {
  const csv = String(csvString || '').replace(/^\uFEFF/, '');
  const rawRows = [];
  let row = [];
  let field = '';
  let quoted = false;
  let closedQuote = false;
  const endField = () => {
    row.push(field.trim());
    field = '';
    closedQuote = false;
  };

  for (let i = 0; i < csv.length; i++) {
    const ch = csv[i];
    if (quoted) {
      if (ch === '"') {
        if (csv[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
          closedQuote = true;
        }
      } else {
        field += ch;
      }
    } else if (ch === ',') {
      endField();
    } else if (ch === '\r' || ch === '\n') {
      endField();
      rawRows.push(row);
      row = [];
      if (ch === '\r' && csv[i + 1] === '\n') i++;
    } else if (ch === '"' && field.trim() === '' && !closedQuote) {
      field = '';
      quoted = true;
    } else if (closedQuote && (ch === ' ' || ch === '\t')) {
      continue;
    } else if (closedQuote) {
      throw new Error('Dấu ngoặc kép không hợp lệ trong file CSV.');
    } else {
      field += ch;
    }
  }
  if (quoted) throw new Error('Ô CSV thiếu dấu ngoặc kép đóng.');
  if (row.length || field.length || closedQuote) {
    endField();
    rawRows.push(row);
  }

  const rows = rawRows.filter(r => r.some(cell => cell !== ''));
  if (rows.length < 2) {
    throw new Error('File CSV phải chứa ít nhất 1 dòng tiêu đề và 1 dòng dữ liệu.');
  }

  const headers = rows[0];
  const matrix = [];
  const batch = [];

  // Match headers to question titles or entry IDs
  const headerToQuestion = {};
  headers.forEach((h, idx) => {
    const matchedQ = questions.find(q => q.title.trim().toLowerCase() === h.trim().toLowerCase() || q.entryId === h);
    if (matchedQ) {
      headerToQuestion[idx] = matchedQ;
    }
  });

  for (let i = 1; i < rows.length; i++) {
    const rowValues = rows[i];
    const rowObj = { _id: i };
    const payload = {};

    headers.forEach((h, hIdx) => {
      const val = rowValues[hIdx] || '';
      rowObj[h] = val;

      const q = headerToQuestion[hIdx];
      if (q) {
        if (q.type === 'CHECKBOX' && val) {
          // Reconstruct checkbox array by matching known options first, fallback to comma split
          if (Array.isArray(q.options) && q.options.length > 0) {
            const matchedOpts = q.options.filter(opt => {
              const escaped = opt.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
              return new RegExp(`(^|,\\s*)${escaped}(\\s*,|$)`).test(val);
            });
            payload[q.entryId] = matchedOpts.length > 0 ? matchedOpts : val.split(/,\s*/).map(s => s.trim()).filter(Boolean);
          } else {
            payload[q.entryId] = val.split(/,\s*/).map(s => s.trim()).filter(Boolean);
          }
        } else {
          payload[q.entryId] = val;
        }
      }
    });

    matrix.push(rowObj);
    batch.push(payload);
  }

  return { matrix, batch, totalRows: matrix.length };
}
