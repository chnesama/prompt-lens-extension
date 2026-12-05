/**
 * JSON extraction + CSP-safe strict schema validator for ReversePromptResult.
 * Avoids `new Function` / `eval` so it works natively under Chrome MV3 CSP.
 */

const VALID_IMAGE_TYPES = new Set([
  'photograph',
  '3d_render',
  'illustration',
  'painting',
  'graphic_design',
  'screenshot',
  'other',
]);

const TOP_LEVEL_KEYS = [
  'prompt',
  'image_type',
  'genre',
  'aspect_ratio',
  'subjects',
  'text_elements',
  'scene',
  'composition',
  'camera',
  'lighting',
  'color',
  'style',
  'must_keep',
  'uncertain',
];

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

/**
 * Extract a JSON object from raw model text.
 * Tries:
 *  1) direct JSON.parse
 *  2) stripping markdown ```json ... ``` fences
 *  3) slicing from the first `{` to the last `}`
 */
export function extractJsonFromText(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    return { ok: false, error: 'Model returned an empty response.' };
  }
  const trimmed = rawText.trim();

  try {
    const parsed = JSON.parse(trimmed);
    if (isPlainObject(parsed)) return { ok: true, data: parsed };
    return { ok: false, error: 'Root JSON value must be an object.' };
  } catch {
    // continue fallbacks
  }

  // Strip code fences if present
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) {
    try {
      const parsed = JSON.parse(fenceMatch[1].trim());
      if (isPlainObject(parsed)) return { ok: true, data: parsed };
    } catch {
      // continue fallback
    }
  }

  // Slice between first `{` and last `}`
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    try {
      const parsed = JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
      if (isPlainObject(parsed)) return { ok: true, data: parsed };
    } catch (err) {
      return { ok: false, error: `Failed to parse JSON: ${err.message}` };
    }
  }

  return { ok: false, error: 'Response did not contain a valid JSON object.' };
}

function checkExactObject(obj, requiredKeys, path, errors) {
  if (!isPlainObject(obj)) {
    errors.push(`${path} must be an object`);
    return false;
  }
  const actualKeys = Object.keys(obj);
  for (const key of requiredKeys) {
    if (!(key in obj)) {
      errors.push(`Missing required property ${path}.${key}`);
    }
  }
  for (const key of actualKeys) {
    if (!requiredKeys.includes(key)) {
      errors.push(`Unexpected property ${path}.${key}`);
    }
  }
  return errors.length === 0;
}

function checkString(val, path, errors, nonEmpty = false) {
  if (typeof val !== 'string') {
    errors.push(`${path} must be a string`);
  } else if (nonEmpty && !val.trim()) {
    errors.push(`${path} must not be empty`);
  }
}

function checkStringArray(arr, path, errors) {
  if (!Array.isArray(arr)) {
    errors.push(`${path} must be an array`);
    return;
  }
  arr.forEach((item, idx) => {
    if (typeof item !== 'string') {
      errors.push(`${path}[${idx}] must be a string`);
    }
  });
}

/**
 * Validate an object against output_schema.json.
 * Returns { valid: boolean, errors: string[] }.
 */
export function validateReversePromptResult(data) {
  const errors = [];
  if (!isPlainObject(data)) {
    return { valid: false, errors: ['Root value must be a JSON object'] };
  }

  checkExactObject(data, TOP_LEVEL_KEYS, '$', errors);

  checkString(data.prompt, '$.prompt', errors, true);
  if (typeof data.image_type !== 'string' || !VALID_IMAGE_TYPES.has(data.image_type)) {
    errors.push(`$.image_type must be one of: ${[...VALID_IMAGE_TYPES].join(', ')}`);
  }
  checkString(data.genre, '$.genre', errors);
  checkString(data.aspect_ratio, '$.aspect_ratio', errors);

  // subjects[]
  if (!Array.isArray(data.subjects)) {
    errors.push('$.subjects must be an array');
  } else {
    const subjKeys = ['id', 'description', 'scale', 'materials', 'colors', 'details', 'pose_or_state', 'position'];
    data.subjects.forEach((s, i) => {
      const p = `$.subjects[${i}]`;
      checkExactObject(s, subjKeys, p, errors);
      if (isPlainObject(s)) {
        for (const k of subjKeys) checkString(s[k], `${p}.${k}`, errors);
      }
    });
  }

  // text_elements[]
  if (!Array.isArray(data.text_elements)) {
    errors.push('$.text_elements must be an array');
  } else {
    const textKeys = ['content', 'position', 'typography', 'color'];
    data.text_elements.forEach((t, i) => {
      const p = `$.text_elements[${i}]`;
      checkExactObject(t, textKeys, p, errors);
      if (isPlainObject(t)) {
        for (const k of textKeys) checkString(t[k], `${p}.${k}`, errors);
      }
    });
  }

  // scene
  const sceneKeys = ['setting', 'background', 'foreground'];
  checkExactObject(data.scene, sceneKeys, '$.scene', errors);
  if (isPlainObject(data.scene)) {
    for (const k of sceneKeys) checkString(data.scene[k], `$.scene.${k}`, errors);
  }

  // composition
  const compKeys = ['shot_size', 'framing', 'layout'];
  checkExactObject(data.composition, compKeys, '$.composition', errors);
  if (isPlainObject(data.composition)) {
    for (const k of compKeys) checkString(data.composition[k], `$.composition.${k}`, errors);
  }

  // camera
  const camKeys = ['angle', 'lens', 'depth_of_field', 'focus'];
  checkExactObject(data.camera, camKeys, '$.camera', errors);
  if (isPlainObject(data.camera)) {
    for (const k of camKeys) checkString(data.camera[k], `$.camera.${k}`, errors);
  }

  // lighting
  const lightKeys = ['key_light', 'fill_and_rim', 'quality', 'color_temperature', 'shadows'];
  checkExactObject(data.lighting, lightKeys, '$.lighting', errors);
  if (isPlainObject(data.lighting)) {
    for (const k of lightKeys) checkString(data.lighting[k], `$.lighting.${k}`, errors);
  }

  // color
  checkExactObject(data.color, ['palette', 'grading'], '$.color', errors);
  if (isPlainObject(data.color)) {
    checkString(data.color.grading, '$.color.grading', errors);
    if (!Array.isArray(data.color.palette)) {
      errors.push('$.color.palette must be an array');
    } else {
      const palKeys = ['name', 'hex', 'area'];
      data.color.palette.forEach((item, i) => {
        const p = `$.color.palette[${i}]`;
        checkExactObject(item, palKeys, p, errors);
        if (isPlainObject(item)) {
          for (const k of palKeys) checkString(item[k], `${p}.${k}`, errors);
        }
      });
    }
  }

  // style
  const styleKeys = ['medium', 'aesthetic', 'texture'];
  checkExactObject(data.style, styleKeys, '$.style', errors);
  if (isPlainObject(data.style)) {
    for (const k of styleKeys) checkString(data.style[k], `$.style.${k}`, errors);
  }

  checkStringArray(data.must_keep, '$.must_keep', errors);
  checkStringArray(data.uncertain, '$.uncertain', errors);

  return { valid: errors.length === 0, errors };
}

/**
 * Produce the clean copyable JSON object for downstream image generators:
 * - removes `uncertain` (analysis-only metadata)
 * - applies user's edited prompt if modified
 */
export function buildCopyableJson(resultObj, editedPrompt) {
  if (!isPlainObject(resultObj)) return null;
  const clone = structuredClone(resultObj);
  delete clone.uncertain;
  if (typeof editedPrompt === 'string' && editedPrompt.trim()) {
    clone.prompt = editedPrompt;
  }
  return clone;
}
