// Icon-only Nuxt UI/App buttons must have an accessible name. A button counts
// as named when it has a label/aria-label/aria-labelledby/title (static or
// bound), spreads attrs with a bare v-bind, or renders any slot content.
const BUTTONS = new Set(['ubutton', 'u-button', 'appbutton', 'app-button']);
const NAME_ATTRS = new Set(['label', 'aria-label', 'aria-labelledby', 'title']);

function attrName(attr) {
  if (!attr.directive) return attr.key.name;
  if (attr.key.name.name !== 'bind') return null;
  const arg = attr.key.argument;
  return arg && arg.type === 'VIdentifier' ? arg.rawName ?? arg.name : '*';
}

export default {
  meta: {
    type: 'problem',
    docs: { description: 'Require an accessible name on icon-only buttons' },
    schema: [],
    messages: { missing: 'Icon-only {{name}} needs an aria-label (or label/title).' },
  },
  create(context) {
    const services = context.sourceCode.parserServices;
    if (!services?.defineTemplateBodyVisitor) return {};
    return services.defineTemplateBodyVisitor({
      VElement(node) {
        if (!BUTTONS.has(node.rawName.toLowerCase())) return;
        const names = node.startTag.attributes.map(attrName).filter(Boolean);
        if (!names.includes('icon') || names.includes('*')) return;
        if (names.some(name => NAME_ATTRS.has(name.toLowerCase()))) return;
        const hasContent = node.children.some(child =>
          child.type !== 'VText' || child.value.trim().length > 0);
        if (hasContent) return;
        context.report({ node: node.startTag, messageId: 'missing', data: { name: node.rawName } });
      },
    });
  },
};
