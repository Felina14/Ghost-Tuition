// @vitest-environment jsdom
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { visibleWords, wordsIn } from './wordCount';

const count = (html: string, exclude = ''): number => {
  document.body.innerHTML = html;
  return visibleWords(document.body, exclude);
};

describe('wordsIn', () => {
  it('counts pieces with a letter or digit, and nothing else', () => {
    expect(wordsIn('')).toBe(0);
    expect(wordsIn('  Check  ')).toBe(1);
    expect(wordsIn('Ask Bones a question')).toBe(4);
    expect(wordsIn('- | ...')).toBe(0);
    expect(wordsIn('100s 10s 1s')).toBe(3);
  });

  it('counts the words of a random sentence joined with random spaces (independent reference: the list length)', () => {
    fc.assert(
      fc.property(fc.array(fc.stringMatching(/^[a-z0-9]{1,8}$/), { maxLength: 30 }), fc.constantFrom(' ', '  ', '\n', '\t'), (words, sep) => {
        expect(wordsIn(words.join(sep))).toBe(words.length);
      }),
    );
  });
});

describe('visibleWords (screens-look P20, table)', () => {
  it.each([
    ['plain text', '<p>one two three</p>', '', 3],
    ['nested text adds up', '<div>one <b>two</b> <i>three four</i></div>', '', 4],
    ['hidden attribute', '<p>one</p><p hidden>two three</p>', '', 1],
    ['aria-hidden decoration', '<p>one</p><div aria-hidden="true">ghost ghost ghost</div>', '', 1],
    ['display none', '<p>one</p><p style="display: none">two</p>', '', 1],
    ['closed dialog (a sheet)', '<p>one</p><dialog>the disclaimer is here</dialog>', '', 1],
    ['open dialog', '<p>one</p><dialog open>two three</dialog>', '', 3],
    ['closed tray (hidden panel)', '<button>Tools</button><div id="tray" hidden>voice air mode typed answer speed</div>', '', 1],
    ['closed details shows only its summary', '<details><summary>More</summary>a b c d</details>', '', 1],
    ['open details shows all', '<details open><summary>More</summary>a b</details>', '', 3],
    ['the bubble is excluded', '<div class="bubble">Let us add two numbers together now</div><button>Check</button>', '.bubble', 1],
    ['an icon button shows no words: its aria-label is heard, not shown', '<button aria-label="Replay the demonstration"><svg></svg></button>', '', 0],
    ['text for screen readers only is not shown', '<button><span class="bones-sr-only">Sound</span><svg></svg></button>', '', 0],
    ['a text button does not count its label again', '<button aria-label="Check the answer">Check</button>', '', 1],
    ['placeholder of an input', '<input placeholder="Ask Bones a question">', '', 4],
    ['alt of an image', '<img alt="a skeleton">', '', 2],
    ['script and style are not words', '<style>.a{color:red}</style><script>var a = 1</script><p>one</p>', '', 1],
    ['a hidden input label is not counted', '<input hidden placeholder="secret words here">', '', 0],
  ])('%s', (_name, html, exclude, want) => {
    expect(count(html as string, exclude as string)).toBe(want);
  });
});
