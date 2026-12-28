function makeApp(React) {
  const h = React.createElement;
  return function App() {
    const [items, setItems] = React.useState(null), [text, setText] = React.useState(''), [big, setBig] = React.useState(false);
    React.useEffect(() => { fetch('/api/items').then((r) => r.json()).then(setItems); }, []);
    if (!items) return h('p', null, 'Loading');
    const add = (e) => { e.preventDefault(); fetch('/api/add', { method: 'POST', body: JSON.stringify({ name: text }) }).then((r) => r.json()).then((x) => { setItems([...items, x]); setText(''); }); };
    return h('main', null, h('h1', null, 'Shopping'), h('ul', null, items.map((x) => h('li', { key: x.id }, big ? x.name.toUpperCase() : x.name))), h('p', null, `${items.length} things`),
      h('form', { onSubmit: add }, h('label', null, 'New thing ', h('input', { value: text, onChange: (e) => setText(e.target.value) })), h('button', { disabled: !text }, 'Add')),
      h('label', null, h('input', { type: 'checkbox', checked: big, onChange: (e) => setBig(e.target.checked) }), 'Large letters'));
  };
}
