export const isMacOS = () =>
  typeof navigator !== 'undefined' &&
  /mac|iphone|ipad|ipod/i.test(navigator.platform || navigator.userAgent || '');

export interface ShortcutEntry {
  group: string;
  label: string;
  keys: string[];
}

export function getShortcutList(): ShortcutEntry[] {
  const mod = isMacOS() ? '⌘' : 'Ctrl';
  const alt = isMacOS() ? '⌥' : 'Alt';
  return [
    { group: 'Files & Saving', label: 'Open PDF', keys: [mod, 'O'] },
    { group: 'Files & Saving', label: 'Save to Local Vault', keys: [mod, 'S'] },
    { group: 'Files & Saving', label: 'Export / Download PDF', keys: [mod, 'Shift', 'S'] },
    { group: 'Files & Saving', label: 'Print Document', keys: [mod, 'P'] },
    { group: 'Files & Saving', label: 'Document Properties', keys: [mod, 'D'] },

    { group: 'Editing', label: 'Undo', keys: [mod, 'Z'] },
    { group: 'Editing', label: 'Redo', keys: [mod, 'Shift', 'Z'] },
    { group: 'Editing', label: 'Copy Selected Annotation', keys: [mod, 'C'] },
    { group: 'Editing', label: 'Paste Annotation', keys: [mod, 'V'] },
    { group: 'Editing', label: 'Delete Selected', keys: ['Delete'] },
    { group: 'Editing', label: 'Find Text in PDF', keys: [mod, 'F'] },

    { group: 'Tools (Single Key)', label: 'Select Tool', keys: ['V'] },
    { group: 'Tools (Single Key)', label: 'Hand / Pan Tool', keys: ['H'] },
    { group: 'Tools (Single Key)', label: 'Add / Edit Text', keys: ['T'] },
    { group: 'Tools (Single Key)', label: 'Highlight Area', keys: ['U'] },
    { group: 'Tools (Single Key)', label: 'Freehand Draw', keys: ['D'] },
    { group: 'Tools (Single Key)', label: 'Sign / Fill & Sign', keys: ['E'] },
    { group: 'Tools (Single Key)', label: 'Sticky Note Comment', keys: ['N'] },
    { group: 'Tools (Single Key)', label: 'Redact Area', keys: ['R'] },
    { group: 'Tools (Single Key)', label: 'Stamp', keys: ['S'] },
    { group: 'Tools (Single Key)', label: 'Whiteout / Cover', keys: ['W'] },
    { group: 'Tools (Single Key)', label: 'Insert Image', keys: ['I'] },
    { group: 'Tools (Single Key)', label: 'Form Field (Text)', keys: ['F'] },

    { group: 'Navigation & View', label: 'Previous / Next Page', keys: ['← / →'] },
    { group: 'Navigation & View', label: 'First / Last Page', keys: ['Home / End'] },
    { group: 'Navigation & View', label: 'Zoom In / Zoom Out', keys: [mod, '+ / −'] },
    { group: 'Navigation & View', label: 'Actual Size (100%)', keys: [mod, '1'] },
    { group: 'Navigation & View', label: 'Fit Page', keys: [mod, '0'] },
    { group: 'Navigation & View', label: 'Fit Width', keys: [mod, 'L'] },
    { group: 'Navigation & View', label: 'Rotate Page Clockwise', keys: [mod, 'Shift', 'R'] },
    { group: 'Navigation & View', label: 'Toggle Left Sidebar', keys: ['F4'] },
    { group: 'Navigation & View', label: 'Toggle Dark Mode', keys: [mod, alt, 'D'] },
    { group: 'Navigation & View', label: 'Keyboard Shortcuts Help', keys: ['?'] },
    { group: 'Navigation & View', label: 'Exit Tool / Close Dialog', keys: ['Esc'] },
  ];
}
