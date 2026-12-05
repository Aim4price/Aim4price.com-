import {
  AD_DESIGN_FIELDS, AD_DESIGN_SIZES, MAX_DESIGN_ELEMENTS, normalizeAdCustomDesign,
  type AdCustomDesign, type AdDesignElement,
} from './ad-custom-design';

export const EXAMPLE_TEMPLATE_CODE = JSON.stringify({
  version: 1,
  size: 'landscape',
  background: '#174d3b',
  elements: [
    { kind: 'photo', photoIndex: 0, x: 0, y: 0, width: 1600, height: 660 },
    { kind: 'text', field: 'title', x: 48, y: 690, width: 980, height: 95, fontSize: 64, color: '#ffffff' },
    { kind: 'text', field: 'contact', x: 48, y: 802, width: 980, height: 60, fontSize: 40, color: '#ffffff' },
    { kind: 'text', field: 'price', x: 1060, y: 682, width: 490, height: 130, align: 'right', color: '#ffd475' },
  ],
}, null, 2);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function parseAdTemplateCode(source: string): AdCustomDesign {
  // Allow indentation and field text on top of the editor's 2 MB embedded artwork budget.
  if (source.length > 2_500_000) throw new Error('Template code is too large. Reduce the embedded artwork.');
  const trimmed = source.trim();
  if (!trimmed) throw new Error('Paste your template code first.');
  const fenced = /^```(?:json)?\s*\n([\s\S]*?)\n\s*```$/i.exec(trimmed);
  let document: unknown;
  try {
    document = JSON.parse(fenced?.[1] ?? trimmed);
  } catch {
    throw new Error('Paste valid JSON. Copy the example for the supported format.');
  }

  if (!isRecord(document) || document.version !== 1 || !Array.isArray(document.elements)) {
    throw new Error('Use template version 1 with an elements array.');
  }
  if (typeof document.size !== 'string' || !Object.hasOwn(AD_DESIGN_SIZES, document.size)) {
    throw new Error('Choose a landscape, square or portrait template size.');
  }
  if (!document.elements.length || document.elements.length > MAX_DESIGN_ELEMENTS) {
    throw new Error(`Include between 1 and ${MAX_DESIGN_ELEMENTS} elements.`);
  }

  for (const [index, element] of document.elements.entries()) {
    if (!isRecord(element) || typeof element.kind !== 'string' || !['text', 'photo', 'logo', 'rectangle', 'circle'].includes(element.kind)) {
      throw new Error(`Layer ${index + 1} must be text, photo, logo, rectangle or circle.`);
    }
    if (element.field !== undefined && (typeof element.field !== 'string' || !Object.hasOwn(AD_DESIGN_FIELDS, element.field))) {
      throw new Error(`Layer ${index + 1} uses an unknown data field. See Format guide for the available fields.`);
    }
  }

  // Normalisation supplies optional defaults. Report unsupported input rather than dropping a user's layers or artwork.
  const design = normalizeAdCustomDesign(document)!;
  if (document.background !== undefined && document.background !== design.background) {
    throw new Error('Use a six-digit hex colour for the background, such as #ffffff.');
  }
  for (const [index, element] of design.elements.entries()) {
    for (const [key, value] of Object.entries(document.elements[index])) {
      if (key === 'id') continue; // The editor assigns unique layer identifiers.
      if (!Object.hasOwn(element, key) || element[key as keyof AdDesignElement] !== value) {
        if (key === 'image') throw new Error(`Layer ${index + 1} needs embedded PNG, JPEG or WebP artwork. All artwork must fit within 2 MB.`);
        throw new Error(`Check “${key}” on layer ${index + 1}. Use the format guide and keep each layer inside the canvas.`);
      }
    }
  }
  return design;
}
