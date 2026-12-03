import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parseManifest } from './parse';
import { printManifest } from './print';

// first-run-fixes task 2.1 (clause 3.1): a manifest with none of the new fields (demo, noDemoText) prints the same bytes as before, and
// other unknown fields are still errors. The golden text below was printed by the code before any first-run-fixes change, less the fields lean-skeleton tasks 2 and 3 removed.

const DOC = {
  "id": "golden",
  "title": "Golden",
  "description": "A golden manifest",
  "icon": "hands",
  "audience": "Everyone",
  "order": 3,
  "featured": true,
  "inputs": [
    "touch",
    "voice"
  ],
  "speechLanguages": [
    "en-US"
  ],
  "coach": "ghost",
  "practiceTest": true,
  "supportLevels": [
    "slow",
    "normal"
  ],
  "initialSupport": "normal",
  "demoSpeeds": {
    "slow": 0.5,
    "normal": 1
  },
  "lessonNotes": [
    "A note",
    "Another note"
  ],
  "items": [
    {
      "id": "a",
      "label": "A",
      "prompt": "Do a",
      "notices": [
        {
          "icon": "warning",
          "text": "Careful"
        }
      ],
      "attemptWindowMs": 3000,
      "pass": {
        "consecutiveCorrect": 2
      },
      "target": {
        "kind": "x",
        "n": 1
      }
    },
    {
      "id": "b",
      "label": "B",
      "pass": {
        "correctOf": {
          "correct": 2,
          "attempts": 3
        }
      },
      "illustration": {
        "caption": "Dot one",
        "shapes": [
          {
            "id": "d1",
            "kind": "dot",
            "x": 0.5,
            "y": 0.5,
            "label": "1",
            "part": "index",
            "on": true
          }
        ]
      }
    }
  ],
  "levels": [
    {
      "id": "L1",
      "items": [
        "a",
        "b"
      ]
    },
    {
      "id": "L2",
      "items": [
        "b"
      ],
      "unavailable": "Soon"
    }
  ]
};

const GOLDEN = [
  "{",
  "  \"id\": \"golden\",",
  "  \"title\": \"Golden\",",
  "  \"description\": \"A golden manifest\",",
  "  \"icon\": \"hands\",",
  "  \"audience\": \"Everyone\",",
  "  \"order\": 3,",
  "  \"featured\": true,",
  "  \"inputs\": [",
  "    \"touch\",",
  "    \"voice\"",
  "  ],",
  "  \"speechLanguages\": [",
  "    \"en-US\"",
  "  ],",
  "  \"coach\": \"ghost\",",
  "  \"practiceTest\": true,",
  "  \"supportLevels\": [",
  "    \"slow\",",
  "    \"normal\"",
  "  ],",
  "  \"initialSupport\": \"normal\",",
  "  \"demoSpeeds\": {",
  "    \"slow\": 0.5,",
  "    \"normal\": 1",
  "  },",
  "  \"lessonNotes\": [",
  "    \"A note\",",
  "    \"Another note\"",
  "  ],",
  "  \"items\": [",
  "    {",
  "      \"id\": \"a\",",
  "      \"label\": \"A\",",
  "      \"prompt\": \"Do a\",",
  "      \"notices\": [",
  "        {",
  "          \"icon\": \"warning\",",
  "          \"text\": \"Careful\"",
  "        }",
  "      ],",
  "      \"attemptWindowMs\": 3000,",
  "      \"pass\": {",
  "        \"consecutiveCorrect\": 2",
  "      },",
  "      \"target\": {",
  "        \"kind\": \"x\",",
  "        \"n\": 1",
  "      }",
  "    },",
  "    {",
  "      \"id\": \"b\",",
  "      \"label\": \"B\",",
  "      \"pass\": {",
  "        \"correctOf\": {",
  "          \"correct\": 2,",
  "          \"attempts\": 3",
  "        }",
  "      },",
  "      \"illustration\": {",
  "        \"caption\": \"Dot one\",",
  "        \"shapes\": [",
  "          {",
  "            \"id\": \"d1\",",
  "            \"kind\": \"dot\",",
  "            \"x\": 0.5,",
  "            \"y\": 0.5,",
  "            \"label\": \"1\",",
  "            \"part\": \"index\",",
  "            \"on\": true",
  "          }",
  "        ]",
  "      }",
  "    }",
  "  ],",
  "  \"levels\": [",
  "    {",
  "      \"id\": \"L1\",",
  "      \"items\": [",
  "        \"a\",",
  "        \"b\"",
  "      ]",
  "    },",
  "    {",
  "      \"id\": \"L2\",",
  "      \"items\": [",
  "        \"b\"",
  "      ],",
  "      \"unavailable\": \"Soon\"",
  "    }",
  "  ]",
  "}",
  "",
].join('\n');

/** Keys that the first-run-fixes tasks add on purpose: the "unknown field" property must not generate them. */
const NEW_KEYS = ['demo', 'noDemoText'];

describe('first-run-fixes preservation: the manifest', () => {
  it('prints a manifest without the new fields exactly as before, and prints it again unchanged', () => {
    const r = parseManifest(JSON.stringify(DOC));
    expect(r.ok, r.ok ? '' : JSON.stringify(r.errors)).toBe(true);
    if (!r.ok) return;
    expect(printManifest(r.manifest)).toBe(GOLDEN);
    const again = parseManifest(GOLDEN);
    expect(again.ok && printManifest(again.manifest)).toBe(GOLDEN);
  });

  // P-F5 (the example list of the existing tests is also kept): an unknown key is an error at its own path, at the root and on an item.
  it('P-F5: any other unknown key is still rejected with "Unknown field", at the root and on an item', () => {
    const keyArb = fc.stringMatching(/^[a-z][a-zA-Z]{2,12}$/).filter((k) => !NEW_KEYS.includes(k) && !(k in DOC) && !['prompt', 'notices', 'attemptWindowMs', 'pass', 'target', 'illustration', 'label', 'id'].includes(k));
    fc.assert(
      fc.property(keyArb, fc.constantFrom('root', 'item'), (key, where) => {
        const doc = structuredClone(DOC) as Record<string, unknown>;
        if (where === 'root') doc[key] = 1;
        else (doc['items'] as Record<string, unknown>[])[0]![key] = 1;
        const r = parseManifest(JSON.stringify(doc));
        expect(r.ok).toBe(false);
        if (r.ok) return;
        const path = where === 'root' ? key : `items[0].${key}`;
        expect(r.errors.find((e) => e.path === path)?.message).toContain('Unknown field');
      }),
    );
  });
});
