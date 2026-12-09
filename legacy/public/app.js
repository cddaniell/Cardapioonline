const app = document.querySelector('#app');
const dialog = document.querySelector('#dialog');
const notice = document.querySelector('#notice');
const money = cents => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const icons = {
  bag: '<path d="M4 8h16l1 13H3L4 8Z"/><path d="M8 9V6a4 4 0 0 1 8 0v3"/>',
  fire: '<path d="M12 22c-4 0-7-3-7-7 0-3 2-5 4-7 0 3 1 4 2 4 2-3 3-6 2-10 4 3 7 8 7 13 0 4-3 7-8 7Z"/><path d="M12 22c-2 0-3-2-3-4 0-1 1-3 3-4 2 1 3 3 3 4 0 2-1 4-3 4Z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  truck: '<path d="M2 5h13v12H2zM15 9h4l3 4v4h-7"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>',
  search: '<circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>'
};
const icon = name => '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icons[name] + '</svg>';
const categories = [['Tudo','✦'], ['Burgers','🍔'], ['Combos','🍟'], ['Acompanhamentos','🥔'], ['Bebidas','🥤'], ['Sobremesas','🍫']];
let menu = [];
let cart = [];
let category = 'Tudo';
let query = '';
let mode = 'Entrega';
let password = '';
let checkoutAttempt;
let timer;
try { cart = JSON.parse(localStorage.getItem('brasa-cart')) || []; } catch {}
if (!Array.isArray(cart)) cart = [];

async function api(path, method = 'GET', data) {
  const headers = password ? { Authorization: 'Bearer ' + password } : {};
  if (data !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch('/api/' + path, { method, headers, body: data === undefined ? undefined : JSON.stringify(data) });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || 'Erro de conexão.');
  return body;
}

function announce(message) {
  notice.textContent = message;
  clearTimeout(timer);
  timer = setTimeout(() => { notice.textContent = ''; }, 3200);
}

function header(ordering = false) {
  return `<header class="top"><div class="shell top-inner">
    <a href="/" class="brand"><span class="brand-icon">${icon('fire')}</span><span>Brasa<span class="brand-accent">.</span><small>BURGER CLUB</small></span></a>
    <nav aria-label="Principal">${ordering ? '<a class="menu-link" href="#cardapio">Cardápio</a><button class="bag" data-cart>' + icon('bag') + ' <span>Meu pedido</span><b id="cart-count">0</b></button>' : '<a href="/">Ver cardápio ' + icon('arrow') + '</a>'}</nav>
  </div></header>`;
}

function showDialog(content) {
  dialog.innerHTML = '<button type="button" class="close" aria-label="Fechar">×</button>' + content;
  dialog.querySelector('.close').onclick = () => dialog.close();
  if (!dialog.open) dialog.showModal();
}

function lines() {
  return cart.flatMap(line => {
    const item = menu.find(product => product.id === line.id && product.available);
    return item && Number.isInteger(line.quantity) && line.quantity > 0 && line.quantity <= 20 ? [{ ...line, item }] : [];
  });
}

function syncCart() {
  localStorage.setItem('brasa-cart', JSON.stringify(cart));
  const count = document.querySelector('#cart-count');
  if (count) count.textContent = lines().reduce((sum, line) => sum + line.quantity, 0);
}

function productCard(item) {
  return `<article class="product"><button class="product-photo" data-product="${item.id}" aria-label="Ver ${esc(item.name)}"><img src="/img/${item.id}.jpg" alt="" width="480" height="280" loading="lazy">${item.tag ? '<span class="tag">' + esc(item.tag) + '</span>' : ''}</button>
    <div class="product-content"><h3>${esc(item.name)}</h3><p>${esc(item.description)}</p><div class="product-bottom"><strong>${money(item.price)}</strong><button class="plus" data-product="${item.id}" aria-label="Adicionar ${esc(item.name)}" ${item.available ? '' : 'disabled'}>${item.available ? '+' : 'Indisponível'}</button></div></div></article>`;
}

function renderProducts() {
  const normalized = query.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{Diacritic}/gu, '');
  const products = menu.filter(item => (category === 'Tudo' || item.category === category) &&
    (item.name + ' ' + item.description).toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{Diacritic}/gu, '').includes(normalized));
  document.querySelector('#products').innerHTML = products.map(productCard).join('') || '<p class="empty">Nenhum item encontrado.</p>';
  document.querySelector('#section-title').textContent = category === 'Tudo' ? 'Da nossa chapa' : category;
  document.querySelectorAll('[data-category]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.category === category)));
}

async function storefront() {
  menu = await api('menu');
  app.innerHTML = header(true) + `<main class="shell">
    <section class="hero"><div class="hero-info"><p class="eyebrow"><span></span> NA CHAPA, FEITO NA HORA</p>
      <h1>Brasa<br><em>Burger.</em></h1><p class="hero-copy">Smash artesanal, pão brioche e molho da casa. Peça seu favorito direto da nossa chapa.</p>
      <a class="primary hero-button" href="#cardapio">Explorar cardápio ${icon('arrow')}</a></div><img class="hero-photo" src="/img/classic.jpg" alt="Hambúrguer com queijo derretido servido no pão brioche" width="1200" height="997" fetchpriority="high"></section>
    <div class="service"><span class="store-open"><i></i> Aberto para pedidos</span><span>${icon('clock')} 25–40 min</span><span>${icon('truck')} Entrega ${money(690)}</span><span class="pickup">Retirada disponível</span></div>
    <section id="cardapio" class="catalog"><div class="catalog-toolbar"><div class="categories" aria-label="Categorias">${categories.map(([label, symbol]) => `<button class="chip" data-category="${label}" aria-pressed="false"><span aria-hidden="true">${symbol}</span>${label}</button>`).join('')}</div>
    <label class="search">${icon('search')}<input type="search" placeholder="Buscar no cardápio" aria-label="Buscar no cardápio"></label></div>
    <div class="section-heading"><div><p class="eyebrow">CARDÁPIO</p><h2 id="section-title">Da nossa chapa</h2></div><span>Feito sob pedido</span></div>
    <div id="products" class="product-grid"></div></section></main>
    <footer class="shell footer"><span>Brasa Burger · Cardápio Online</span><a href="/painel">Painel do restaurante ${icon('arrow')}</a></footer>`;
  app.querySelector('input[type=search]').oninput = event => { query = event.target.value; renderProducts(); };
  renderProducts();
  syncCart();
}

function showProduct(id) {
  const item = menu.find(product => product.id === id);
  if (!item) return;
  showDialog(`<img class="dialog-photo" src="/img/${item.id}.jpg" alt=""><h2 id="dialog-title">${esc(item.name)}</h2><p>${esc(item.description)}</p><form id="product-form">
    ${item.category === 'Burgers' ? '<label class="option"><input type="checkbox" name="extra"> Cheddar extra <strong>+ R$ 4,00</strong></label>' : ''}
    <label>Quantidade<input name="quantity" type="number" min="1" max="20" value="1" required></label>
    <button class="primary wide" ${item.available ? '' : 'disabled'}>${item.available ? 'Adicionar · ' + money(item.price) : 'Indisponível'}</button></form>`);
  const form = dialog.querySelector('form');
  form.oninput = () => {
    if (item.available) form.querySelector('button').textContent = 'Adicionar · ' + money((item.price + (form.elements.extra?.checked ? 400 : 0)) * Number(form.elements.quantity.value));
  };
  form.onsubmit = event => {
    event.preventDefault();
    const extra = Boolean(form.elements.extra?.checked);
    const quantity = Number(form.elements.quantity.value);
    const line = cart.find(entry => entry.id === id && entry.extra === extra);
    if ((line?.quantity || 0) + quantity > 20) return announce('Limite de 20 unidades por opção.');
    if (line) line.quantity += quantity;
    else cart.push({ id, quantity, extra });
    syncCart();
    dialog.close();
    announce(item.name + ' adicionado ao pedido.');
  };
}

function showCart(values = {}) {
  const active = lines();
  const subtotal = active.reduce((sum, line) => sum + (line.item.price + (line.extra ? 400 : 0)) * line.quantity, 0);
  const fee = mode === 'Entrega' && active.length ? 690 : 0;
  const total = subtotal + fee;
  showDialog(`<h2 id="dialog-title">Meu pedido</h2>${active.length ? `
    <ul class="cart-list">${active.map(line => `<li><span><strong>${line.quantity}× ${esc(line.item.name)}</strong>${line.extra ? '<small>Cheddar extra</small>' : ''}</span><button class="ghost" data-remove="${cart.findIndex(entry => entry.id === line.id && entry.extra === line.extra)}" aria-label="Remover uma unidade de ${esc(line.item.name)}">−</button><strong>${money((line.item.price + (line.extra ? 400 : 0)) * line.quantity)}</strong></li>`).join('')}</ul>
    <form id="checkout"><fieldset><legend>Como quer receber?</legend><label class="option"><input name="mode" type="radio" value="Entrega" ${mode === 'Entrega' ? 'checked' : ''}> Entrega</label><label class="option"><input name="mode" type="radio" value="Retirada" ${mode === 'Retirada' ? 'checked' : ''}> Retirada</label></fieldset>
    <label>Seu nome<input name="name" autocomplete="name" maxlength="80" required value="${esc(values.name)}"></label>
    <label>Telefone com DDD<input name="phone" type="tel" autocomplete="tel" maxlength="25" required value="${esc(values.phone)}"></label>
    <label id="address-field" ${mode === 'Retirada' ? 'hidden' : ''}>Endereço de entrega<input name="address" autocomplete="street-address" placeholder="Rua, número, bairro e CEP" maxlength="220" ${mode === 'Entrega' ? 'required' : ''} value="${esc(values.address)}"></label>
    <label>Pagamento<select name="payment">${['Cartão na entrega ou retirada', 'Pix na entrega ou retirada', 'Dinheiro'].map(option => `<option ${option === values.payment ? 'selected' : ''}>${option}</option>`).join('')}</select></label>
    <label>Observações <span>(opcional)</span><textarea name="note" maxlength="280" rows="2">${esc(values.note)}</textarea></label>
    <div class="amount"><span>Taxa de entrega</span><span id="fee">${money(fee)}</span></div><div class="amount total"><strong>Total</strong><strong id="total">${money(total)}</strong></div>
    <p class="error" id="checkout-error" role="alert"></p><button class="primary wide">Confirmar pedido ${icon('arrow')}</button>
    </form>` : '<p>Seu carrinho está vazio.</p><button class="primary wide" id="continue">Explorar cardápio</button>'}`);
  const form = dialog.querySelector('form');
  if (!form) {
    dialog.querySelector('#continue').onclick = () => { dialog.close(); location.hash = 'cardapio'; };
    return;
  }
  const formValues = () => Object.fromEntries(new FormData(form));
  form.onchange = event => {
    if (event.target.name !== 'mode') return;
    mode = formValues().mode;
    const delivery = mode === 'Entrega';
    form.querySelector('#address-field').hidden = !delivery;
    form.elements.address.required = delivery;
    form.querySelector('#fee').textContent = money(delivery ? 690 : 0);
    form.querySelector('#total').textContent = money(subtotal + (delivery ? 690 : 0));
  };
  dialog.querySelectorAll('[data-remove]').forEach(button => button.onclick = () => {
    const index = Number(button.dataset.remove);
    cart[index].quantity -= 1;
    if (!cart[index].quantity) cart.splice(index, 1);
    syncCart();
    showCart(formValues());
  });
  form.onsubmit = async event => {
    event.preventDefault();
    const button = form.querySelector('button');
    button.disabled = true;
    const input = { ...formValues(), items: active.map(({ id, quantity, extra }) => ({ id, quantity, extra })), total: subtotal + (mode === 'Entrega' ? 690 : 0) };
    const signature = JSON.stringify(input);
    if (checkoutAttempt?.signature !== signature) checkoutAttempt = { signature, key: crypto.randomUUID() };
    try {
      const order = await api('orders', 'POST', { ...input, key: checkoutAttempt.key });
      cart = [];
      syncCart();
      location.href = '/pedido/' + order.token;
    } catch (error) {
      form.querySelector('#checkout-error').textContent = error.message;
      button.disabled = false;
    }
  };
}

async function trackingPage(token) {
  app.innerHTML = header() + '<main class="shell content"><section class="surface narrow" id="tracking" aria-live="polite"></section></main>';
  const target = document.querySelector('#tracking');
  let snapshot = '';
  const update = async () => {
    try {
      const order = await api('tracking/' + token);
      if (JSON.stringify(order) === snapshot) return;
      snapshot = JSON.stringify(order);
      target.innerHTML = `<p class="eyebrow">ACOMPANHAMENTO</p><h1>Pedido #${order.number}</h1><p class="status">${esc(order.status)}</p><p>${esc(order.mode)} · ${money(order.total)}</p><ol class="timeline">${order.history.map(event => `<li><strong>${esc(event.status)}</strong><time>${new Date(event.at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</time>${event.reason ? '<p>' + esc(event.reason) + '</p>' : ''}</li>`).join('')}</ol><a href="/">Voltar ao cardápio →</a>`;
    } catch (error) {
      snapshot = '';
      target.innerHTML = '<p role="alert">' + esc(error.message) + '</p>';
    }
  };
  await update();
  setInterval(update, 5000);
}

async function panel(kitchen) {
  app.innerHTML = header() + `<main class="shell content"><p class="eyebrow">BRASA BURGER</p><h1>${kitchen ? 'Cozinha' : 'Gerenciador de pedidos'}</h1><nav class="panel-nav"><a href="/painel">Pedidos</a><a href="/cozinha">Cozinha</a></nav><section id="panel-view"></section></main>`;
  const view = document.querySelector('#panel-view');
  let refresh;
  let lastData = '';
  let filter = 'Todos';
  const transitions = { Recebido: 'Aceito', Aceito: 'Em preparo', 'Em preparo': 'Pronto', 'Saiu para entrega': 'Entregue' };
  async function load(force = false) {
    const [orders, products] = await Promise.all([api('panel/orders'), api('menu')]);
    const data = JSON.stringify({ orders, products, filter });
    if (!force && data === lastData) return;
    lastData = data;
    const visible = orders.filter(order => kitchen ? ['Aceito', 'Em preparo'].includes(order.status) : filter === 'Todos' || filter === order.status);
    view.innerHTML = `<div class="metrics">${[['Novos', orders.filter(order => order.status === 'Recebido').length], ['Em preparo', orders.filter(order => order.status === 'Em preparo').length], ['Total concluído na fila', money(orders.filter(order => ['Entregue','Retirado'].includes(order.status)).reduce((sum, order) => sum + order.total, 0))]].map(([label, value]) => '<div class="surface"><small>' + label + '</small><strong>' + value + '</strong></div>').join('')}</div>
    ${kitchen ? '' : '<label class="filter">Filtrar por status<select id="filter">' + ['Todos', 'Recebido', 'Aceito', 'Em preparo', 'Pronto', 'Saiu para entrega', 'Entregue', 'Retirado', 'Recusado'].map(status => '<option ' + (status === filter ? 'selected' : '') + '>' + status + '</option>').join('') + '</select></label>'}
    <div class="order-grid">${visible.map(order => {
      const next = order.status === 'Pronto' ? (order.mode === 'Entrega' ? 'Saiu para entrega' : 'Retirado') : transitions[order.status];
      return `<article class="surface order"><div class="amount"><h2>Pedido #${order.number}</h2><span class="status">${esc(order.status)}</span></div><small>${esc(order.mode)} · ${new Date(order.history[0].at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</small>
      <ul>${order.items.map(item => '<li>' + item.quantity + '× ' + esc(item.name) + (item.extra ? ' · ' + esc(item.extra) : '') + '</li>').join('')}</ul>${order.note ? '<p>' + esc(order.note) + '</p>' : ''}
      ${kitchen ? '' : '<p>' + esc(order.name) + ' · ' + esc(order.phone) + '<br>' + esc(order.address) + '<br>' + esc(order.payment) + ' · ' + money(order.total) + '</p>'}
      <div class="actions">${next ? `<button class="primary" data-next="${esc(next)}" data-current="${esc(order.status)}" data-number="${order.number}">${esc(next)}</button>` : ''}${!kitchen && ['Recebido','Aceito'].includes(order.status) ? `<button class="ghost" data-reject="${order.number}" data-current="${esc(order.status)}">Recusar</button>` : ''}<button class="ghost" data-print="${order.number}">Imprimir</button></div></article>`;
    }).join('') || '<p class="empty">Nenhum pedido nesta fila.</p>'}</div>
    ${kitchen ? '' : `<section class="surface manage"><h2>Disponibilidade do cardápio</h2>${products.map(item => `<label class="option"><input type="checkbox" data-available="${item.id}" ${item.available ? 'checked' : ''}> ${esc(item.name)}</label>`).join('')}</section>`}`;
  }

  view.onchange = async event => {
    const element = event.target;
    try {
      if (element.id === 'filter') filter = element.value;
      if (element.dataset.available) await api('panel/menu/' + element.dataset.available, 'PATCH', { available: element.checked });
      await load(true);
    } catch (error) { announce(error.message); await load(true).catch(() => {}); }
  };
  view.onclick = async event => {
    const button = event.target.closest('button');
    if (!button) return;
    const { next, current, number, reject, print } = button.dataset;
    if (print) {
      const item = button.closest('.order');
      item.classList.add('print-order');
      window.print();
      item.classList.remove('print-order');
      return;
    }
    async function send(id, to, reason) {
      try {
        await api('panel/orders/' + id, 'PATCH', { from: current, to, reason });
        dialog.close();
      } catch (error) { announce(error.message); }
      await load(true).catch(error => announce(error.message));
    }
    if (next) { button.disabled = true; await send(number, next); }
    if (reject) {
      showDialog('<h2 id="dialog-title">Recusar pedido</h2><form><label>Motivo<textarea required maxlength="280"></textarea></label><button class="primary">Confirmar recusa</button></form>');
      dialog.querySelector('form').onsubmit = async submit => {
        submit.preventDefault();
        await send(reject, 'Recusado', dialog.querySelector('textarea').value.trim());
      };
    }
  };
  view.innerHTML = '<form class="surface narrow" id="login"><label>Senha do painel<input type="password" autocomplete="current-password" required></label><p role="alert" class="error"></p><button class="primary">Entrar</button></form>';
  view.querySelector('form').onsubmit = async event => {
    event.preventDefault();
    const form = event.target;
    password = form.querySelector('input').value;
    try {
      await load(true);
      clearInterval(refresh);
      refresh = setInterval(() => load().catch(error => announce(error.message)), 5000);
    } catch (error) {
      password = '';
      form.querySelector('.error').textContent = error.message;
    }
  };
}

app.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.hasAttribute('data-cart')) showCart();
  if (button.dataset.product) showProduct(button.dataset.product);
  if (button.dataset.category) { category = button.dataset.category; renderProducts(); }
});

const route = location.pathname;
try {
  if (route.startsWith('/pedido/')) await trackingPage(route.split('/')[2]);
  else if (route === '/painel' || route === '/cozinha') await panel(route === '/cozinha');
  else await storefront();
} catch (error) {
  app.innerHTML = header() + '<main class="shell content"><p role="alert">' + esc(error.message) + '</p><a href="">Tentar novamente</a></main>';
}
