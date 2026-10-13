// Type and radius come from the design tokens (docs/DESIGN.md "Roles"): text-eyebrow/caption/micro,
// tracking-eyebrow, rounded-card/sheet and the Tailwind scale. Warns on hard-coded font sizes,
// letter-spacing and radii in static template classes so drift stays visible. Geometry that
// genuinely needs a literal (media overlays, calculated layout) can keep it with a disable comment.
const LITERAL = /(?:^|\s)(?:[\w-]+:)*(text-\[\d[\d.]*(?:px|rem|em)\]|tracking-\[-?\d[\d.]*(?:px|rem|em)\]|rounded(?:-[a-z]{1,2})?-\[(?:\d[\d.]*(?:px|rem|em)|var\(--mobile-surface-radius\))\])/g;

export default {
  meta: {
    type: 'suggestion',
    docs: { description: 'Prefer design tokens over arbitrary type and radius values' },
    schema: [],
    messages: { literal: '{{value}}: use a design token (text-eyebrow/caption/micro, tracking-eyebrow, rounded-card/sheet) or the Tailwind scale.' },
  },
  create(context) {
    const services = context.sourceCode.parserServices;
    if (!services?.defineTemplateBodyVisitor) return {};
    return services.defineTemplateBodyVisitor({
      'VAttribute[directive=false][key.name="class"]'(node) {
        const value = node.value?.value;
        if (!value) return;
        for (const match of value.matchAll(LITERAL)) {
          context.report({ node, messageId: 'literal', data: { value: match[1] } });
        }
      },
    });
  },
};
