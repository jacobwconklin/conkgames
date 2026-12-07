import { Decoration, MatchDecorator, ViewPlugin } from '@codemirror/view';

const groups = new MatchDecorator({
  regexp: /^ +/g,
  decorate(add, from, to) {
    for (let start = from; start + 4 <= to; start += 4) {
      add(start, start + 4, Decoration.mark({
        class: 'cm-indentBox',
        attributes: { 'data-indent-group': String(start - from), title: '4 spaces' },
      }));
    }
  },
});

export const indentationBoxes = ViewPlugin.fromClass(class {
  constructor(view) { this.decorations = groups.createDeco(view); }
  update(update) { this.decorations = groups.updateDeco(update, this.decorations); }
}, { decorations: plugin => plugin.decorations });
