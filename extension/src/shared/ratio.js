import { COMMON_ASPECT_RATIOS } from './constants.js';
import { getPromptBundle } from '../prompts/bundled.js';

function gcd(a, b) {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x || 1;
}

/**
 * Exact ratio reduced by GCD; if either reduced component exceeds 50,
 * format as a decimal relative to 1 (e.g. "1.78:1" or "1:1.33").
 */
export function computeExactRatio(width, height) {
  if (!width || !height || width <= 0 || height <= 0) return '1:1';
  const g = gcd(width, height);
  const rw = Math.round(width / g);
  const rh = Math.round(height / g);
  if (rw <= 50 && rh <= 50) {
    return `${rw}:${rh}`;
  }
  if (width >= height) {
    return `${(width / height).toFixed(2).replace(/\.?0+$/, '')}:1`;
  }
  return `1:${(height / width).toFixed(2).replace(/\.?0+$/, '')}`;
}

/**
 * Nearest common image-generation aspect ratio by |log(w/h) - log(rw/rh)|.
 */
export function computeNearestRatio(width, height) {
  if (!width || !height || width <= 0 || height <= 0) return '1:1';
  const targetLog = Math.log(width / height);
  let best = COMMON_ASPECT_RATIOS[0];
  let bestDist = Infinity;
  for (const candidate of COMMON_ASPECT_RATIOS) {
    const dist = Math.abs(targetLog - Math.log(candidate.w / candidate.h));
    if (dist < bestDist) {
      bestDist = dist;
      best = candidate;
    }
  }
  return best.label;
}

/**
 * Filter page alt/title hints per template spec:
 * - at least 4 characters after trimming
 * - not a bare filename or generic placeholder ("image", "photo", "picture", "img", "图片")
 * - truncated to 120 characters, collapsed whitespace, stripped control chars
 */
export function sanitizePageHint(raw) {
  if (typeof raw !== 'string') return '';
  const cleaned = raw
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/"/g, "'")
    .trim();
  if (cleaned.length < 4) return '';
  if (/^(image|img|photo|picture|pic|avatar|banner|thumbnail|icon|logo|untitled|图片|照片|封面|缩略图)(\s*\d+)?$/i.test(cleaned)) {
    return '';
  }
  // Looks like a filename (e.g. DSC_0192.jpg, 20261127-abcd.webp) or raw URL
  if (/^https?:\/\//i.test(cleaned)) return '';
  if (/^[\w.-]+\.(jpe?g|png|webp|gif|avif|bmp|svg|heic)$/i.test(cleaned)) return '';
  if (/^(?=.*\d)[0-9a-f_-]{8,}$/i.test(cleaned)) return '';
  return cleaned.slice(0, 120);
}

/**
 * Render USER_MESSAGE_TEMPLATE (EN or ZH) with values and conditional [[tag]] lines.
 */
export function buildUserMessage({
  srcWidth,
  srcHeight,
  sentWidth,
  sentHeight,
  focus = 'auto',
  resized = false,
  region = false,
  screenshot = false,
  pageHint = '',
  language = 'en',
}) {
  const { userMessageTemplate } = getPromptBundle(language);
  const exactRatio = computeExactRatio(srcWidth, srcHeight);
  const nearestRatio = computeNearestRatio(srcWidth, srcHeight);
  const cleanHint = sanitizePageHint(pageHint);

  const flags = {
    resized: Boolean(resized),
    region: Boolean(region),
    screenshot: Boolean(screenshot),
    page_hint: Boolean(cleanHint),
  };

  const vars = {
    src_width: String(srcWidth),
    src_height: String(srcHeight),
    sent_width: String(sentWidth ?? srcWidth),
    sent_height: String(sentHeight ?? srcHeight),
    exact_ratio: exactRatio,
    nearest_ratio: nearestRatio,
    focus: String(focus || 'auto'),
    alt_or_title: cleanHint,
  };

  const lines = userMessageTemplate.split(/\r?\n/);
  const output = [];
  for (const line of lines) {
    const condMatch = line.match(/^\[\[([a-z_]+)\]\]\s*(.*)$/);
    let text = line;
    if (condMatch) {
      const flagName = condMatch[1];
      if (!flags[flagName]) continue;
      text = condMatch[2];
    }
    text = text.replace(/\{\{([a-z_]+)\}\}/g, (_, key) => vars[key] ?? '');
    output.push(text);
  }
  return {
    message: output.join('\n').trim(),
    exactRatio,
    nearestRatio,
  };
}

export function buildRepairMessage(validationError, language = 'en') {
  const { repairMessageTemplate } = getPromptBundle(language);
  return repairMessageTemplate.replace(
    '{{validation_error}}',
    String(validationError || 'Invalid JSON structure.')
  );
}
