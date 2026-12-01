/* ===== Achados e Perdidos - IFRN Campus Lajes =====
   PROTÓTIPO: os dados ficam no localStorage do navegador.
   As permissões abaixo são aplicadas no JavaScript; a segurança de verdade
   precisa vir do back-end (Spring Security) quando você ligar a API. */
(function () {
  'use strict';

  /* ---------- Constantes ---------- */
  const CATEGORIAS = ['Documentos', 'Eletrônicos', 'Material escolar', 'Roupas', 'Chaves', 'Outros'];
  const LOCAIS = ['Biblioteca', 'Refeitório', 'Salas de aula', 'Quadra', 'Laboratórios', 'Corredores', 'Outro'];
  const EMOJI = { 'Documentos': '🪪', 'Eletrônicos': '🎧', 'Material escolar': '🎒', 'Roupas': '🧥', 'Chaves': '🔑', 'Outros': '📦' };
  const PERFIS = { aluno: 'Aluno(a)', professor: 'Professor(a)', apac: 'APAC' };
  const STATUS = { achado: 'Achado', procurado: 'Procurado', devolvido: 'Devolvido' };
  // [texto, classe de cor já existente no CSS]
  const SIT = {
    aguardando: ['Aguardando análise', 'procurado'],
    aprovado: ['Aprovado · devolvido', 'achado'],
    recusado: ['Recusado', 'devolvido']
  };
  const K = { users: 'ap_users', items: 'ap_items', claims: 'ap_claims', sessao: 'ap_sessao' };

  /* ---------- Helpers ---------- */
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  function isoLocal(d) {
    const x = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
    return x.toISOString().slice(0, 10);
  }
  const hojeISO = () => isoLocal(new Date());
  function diasAtras(n) {
    const d = new Date();
    d.setDate(d.getDate() - n);
    return isoLocal(d);
  }
  const fmt = (iso) => { const [, m, d] = iso.split('-'); return d + '/' + m; };
  const fmtLongo = (iso) => { const [y, m, d] = iso.split('-'); return d + '/' + m + '/' + y; };

  // Cria elementos sem innerHTML (evita injeção de HTML pelo texto digitado)
  function h(tag, props = {}, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') e.className = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) e.setAttribute(k, v);
    }
    for (const kid of kids.flat()) {
      if (kid == null || kid === false) continue;
      e.append(kid.nodeType ? kid : document.createTextNode(kid));
    }
    return e;
  }

  async function hash(s) {
    const txt = 'ifrn-ap:' + s;
    try {
      const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(txt));
      return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
    } catch (e) {
      let n = 0;
      for (const c of txt) n = (n * 31 + c.charCodeAt(0)) | 0;
      return 'f' + n;
    }
  }

  /* ---------- Estado e armazenamento ---------- */
  let users = [], items = [], claims = [], sessao = null;
  const F = { busca: '', categoria: '', local: '', chip: 'todos', verTodos: false };
  let tipoForm = 'achado';
  let fotoData = null;

  function ler(chave, padrao) {
    try {
      const v = localStorage.getItem(chave);
      return v === null ? padrao : JSON.parse(v);
    } catch (e) { return padrao; }
  }
  function carregar() {
    users = ler(K.users, []);
    items = ler(K.items, []);
    claims = ler(K.claims, []);
    sessao = ler(K.sessao, null);
  }
  function salvar() {
    try {
      localStorage.setItem(K.users, JSON.stringify(users));
      localStorage.setItem(K.items, JSON.stringify(items));
      localStorage.setItem(K.claims, JSON.stringify(claims));
      return true;
    } catch (e) { return false; }
  }
  function salvarSessao() {
    try { localStorage.setItem(K.sessao, JSON.stringify(sessao)); } catch (e) { /* ignora */ }
  }

  /* ---------- Permissões ---------- */
  const usuarioAtual = () => users.find((u) => u.id === sessao) || null;
  const ehApac = (u) => !!u && u.perfil === 'apac';
  const podePublicar = (u) => !!u && ['aluno', 'professor', 'apac'].includes(u.perfil);
  const podePedirDevolucao = (u) => !!u && (u.perfil === 'aluno' || u.perfil === 'professor');
  const nomeUser = (id) => (users.find((u) => u.id === id) || { nome: 'Usuário removido' }).nome;
  const perfilUser = (id) => (users.find((u) => u.id === id) || { perfil: '' }).perfil;

  /* ---------- Dados de exemplo ---------- */
  async function semear() {
    if (localStorage.getItem(K.users) === null) {
      users = [
        { id: 'u-apac', nome: 'Servidor APAC (teste)', email: 'apac@ifrn.edu.br', perfil: 'apac', hash: await hash('apac123') },
        { id: 'u-aluno', nome: 'Aluno Teste', email: 'aluno@ifrn.edu.br', perfil: 'aluno', hash: await hash('aluno123') },
        { id: 'u-prof', nome: 'Professor Teste', email: 'prof@ifrn.edu.br', perfil: 'professor', hash: await hash('prof123') }
      ];
    }
    if (localStorage.getItem(K.items) === null) {
      const base = [
        ['AP-0037', 'Casaco cinza', 'Roupas', 'Laboratórios', 9, 'achado', '🧥'],
        ['AP-0038', 'Carteirinha estudantil', 'Documentos', 'Corredores', 5, 'devolvido', '🪪'],
        ['AP-0039', 'Fone de ouvido', 'Eletrônicos', 'Salas de aula', 4, 'achado', '🎧'],
        ['AP-0040', 'Garrafa térmica azul', 'Outros', 'Refeitório', 3, 'procurado', '🧴'],
        ['AP-0041', 'Chaveiro com 3 chaves', 'Chaves', 'Quadra', 2, 'achado', '🔑'],
        ['AP-0042', 'Mochila preta', 'Material escolar', 'Biblioteca', 1, 'achado', '🎒']
      ];
      items = base.map(([codigo, nome, categoria, local, dias, status, emoji], n) => ({
        id: 'seed-' + codigo, codigo, nome, categoria, local, data: diasAtras(dias),
        descricao: '', foto: null, emoji, status, autorId: 'sistema', criadoEm: Date.now() - (6 - n) * 1000
      }));
    }
    salvar();
  }

  function proxCodigo() {
    const nums = items.map((i) => parseInt(String(i.codigo).replace(/\D/g, ''), 10) || 0);
    return 'AP-' + String(Math.max(0, ...nums) + 1).padStart(4, '0');
  }

  /* ---------- Toast e modal ---------- */
  let tToast;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('mostra');
    clearTimeout(tToast);
    tToast = setTimeout(() => t.classList.remove('mostra'), 3800);
  }

  const dlg = $('#modal');
  function abrirModal(titulo, ...conteudo) {
    $('#modal-conteudo').replaceChildren(
      h('div', { class: 'modal-topo' },
        h('h3', {}, titulo),
        h('button', { class: 'modal-fechar', type: 'button', 'aria-label': 'Fechar', onclick: fecharModal }, '×')),
      ...conteudo
    );
    if (!dlg.open) dlg.showModal();
  }
  function fecharModal() { if (dlg.open) dlg.close(); }
  dlg.addEventListener('click', (e) => { if (e.target === dlg) fecharModal(); });

  const campo = (rotulo, attrs) => h('label', {}, rotulo, h('input', attrs));

  /* ---------- Login / cadastro ---------- */
  function modalLogin(aba = 'entrar') {
    const msg = h('p', { class: 'msg-erro', role: 'alert' });
    const abas = h('div', { class: 'filtros' },
      h('button', { type: 'button', class: 'filtro' + (aba === 'entrar' ? ' ativo' : ''), onclick: () => modalLogin('entrar') }, 'Entrar'),
      h('button', { type: 'button', class: 'filtro' + (aba === 'cadastro' ? ' ativo' : ''), onclick: () => modalLogin('cadastro') }, 'Criar conta'));

    let form;
    if (aba === 'entrar') {
      form = h('form', { class: 'formulario', novalidate: true },
        campo('E-mail', { type: 'email', name: 'email', autocomplete: 'username' }),
        campo('Senha', { type: 'password', name: 'senha', autocomplete: 'current-password' }),
        msg,
        h('button', { type: 'submit', class: 'botao' }, 'Entrar'),
        h('p', { class: 'nota' }, 'Contas de teste: apac@ifrn.edu.br / apac123 · prof@ifrn.edu.br / prof123 · aluno@ifrn.edu.br / aluno123'));
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const f = new FormData(form);
        const email = String(f.get('email')).trim().toLowerCase();
        const u = users.find((x) => x.email === email);
        if (!u || u.hash !== await hash(String(f.get('senha')))) { msg.textContent = 'E-mail ou senha incorretos.'; return; }
        sessao = u.id; salvarSessao(); fecharModal(); renderTudo();
        toast('Bem-vindo(a), ' + u.nome.split(' ')[0] + '!');
      });
    } else {
      const perfil = h('select', { name: 'perfil' },
        h('option', { value: 'aluno' }, 'Aluno(a)'),
        h('option', { value: 'professor' }, 'Professor(a)'));
      form = h('form', { class: 'formulario', novalidate: true },
        campo('Nome completo', { type: 'text', name: 'nome', maxlength: '80' }),
        campo('E-mail', { type: 'email', name: 'email', autocomplete: 'username' }),
        h('label', {}, 'Eu sou', perfil),
        campo('Senha (mín. 6 caracteres)', { type: 'password', name: 'senha', autocomplete: 'new-password' }),
        msg,
        h('button', { type: 'submit', class: 'botao' }, 'Criar conta'),
        h('p', { class: 'nota' }, 'Contas da APAC não são criadas aqui: só um servidor da APAC pode cadastrar outro.'));
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const f = new FormData(form);
        const nome = String(f.get('nome')).trim();
        const email = String(f.get('email')).trim().toLowerCase();
        const senha = String(f.get('senha'));
        const per = String(f.get('perfil'));
        if (nome.length < 3) { msg.textContent = 'Informe seu nome completo.'; return; }
        if (!/^\S+@\S+\.\S+$/.test(email)) { msg.textContent = 'E-mail inválido.'; return; }
        if (senha.length < 6) { msg.textContent = 'A senha precisa de pelo menos 6 caracteres.'; return; }
        if (!['aluno', 'professor'].includes(per)) { msg.textContent = 'Perfil inválido.'; return; }
        if (users.some((x) => x.email === email)) { msg.textContent = 'Já existe uma conta com esse e-mail.'; return; }
        const u = { id: uid(), nome, email, perfil: per, hash: await hash(senha) };
        users.push(u);
        if (!salvar()) { users.pop(); msg.textContent = 'Não foi possível salvar o cadastro.'; return; }
        sessao = u.id; salvarSessao(); fecharModal(); renderTudo();
        toast('Conta criada! Você já está logado.');
      });
    }
    abrirModal(aba === 'entrar' ? 'Entrar' : 'Criar conta', abas, form);
  }

  function sair() {
    sessao = null; salvarSessao(); fecharModal(); renderTudo();
    toast('Você saiu da conta.');
  }

  /* ---------- Cartões / filtros ---------- */
  function itensFiltrados() {
    const q = norm(F.busca);
    const limite = diasAtras(7);
    return items.filter((i) => {
      if (q && !norm([i.nome, i.descricao, i.codigo, i.categoria, i.local].join(' ')).includes(q)) return false;
      if (F.categoria && i.categoria !== F.categoria) return false;
      if (F.local && i.local !== F.local) return false;
      if (F.chip === 'achado' && i.status !== 'achado') return false;
      if (F.chip === 'procurado' && i.status !== 'procurado') return false;
      if (F.chip === '7dias' && i.data < limite) return false;
      return true;
    }).sort((a, b) => b.data.localeCompare(a.data) || b.criadoEm - a.criadoEm);
  }

  function fotoEl(i, grande) {
    return h('div', { class: 'foto' + (grande ? ' grande' : '') },
      i.foto ? h('img', { src: i.foto, alt: i.nome, loading: 'lazy' }) : (i.emoji || EMOJI[i.categoria] || '📦'));
  }

  function cartao(i) {
    const abrir = () => abrirItem(i.id);
    return h('article', {
      class: 'cartao', tabindex: '0', role: 'button', 'aria-label': 'Ver detalhes de ' + i.nome,
      onclick: abrir,
      onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrir(); } }
    },
      fotoEl(i),
      h('div', { class: 'info' },
        h('span', { class: 'codigo' }, i.codigo),
        h('h3', {}, i.nome),
        h('span', { class: 'detalhe' }, i.local + ' · ' + fmt(i.data)),
        h('span', { class: 'status ' + i.status }, STATUS[i.status])));
  }

  function renderCartoes() {
    const lista = itensFiltrados();
    const limite = 6;
    const mostrar = F.verTodos ? lista : lista.slice(0, limite);
    $('#lista-cartoes').replaceChildren(
      ...(mostrar.length ? mostrar.map(cartao) : [h('p', { class: 'vazio' }, 'Nenhum objeto encontrado com esses filtros.')]));
    $('#contagem').textContent = lista.length
      ? lista.length + (lista.length === 1 ? ' objeto' : ' objetos') + ' · os mais recentes aparecem primeiro.'
      : 'Os mais recentes aparecem primeiro.';
    const btn = $('#btn-ver-todos');
    btn.hidden = lista.length <= limite;
    btn.textContent = F.verTodos ? 'Ver menos' : 'Ver todos (' + lista.length + ')';
  }

  /* ---------- Detalhe do objeto ---------- */
  const par = (k, v) => [h('dt', {}, k), h('dd', {}, v)];

  function abrirItem(id) {
    const i = items.find((x) => x.id === id);
    if (!i) return;
    const u = usuarioAtual();

    const dados = h('dl', { class: 'dados' },
      par('Código', i.codigo), par('Situação', h('span', { class: 'status ' + i.status }, STATUS[i.status])),
      par('Categoria', i.categoria), par('Local', i.local), par('Data', fmtLongo(i.data)),
      par('Descrição', i.descricao || '—'));
    if (ehApac(u)) dados.append(...par('Registrado por', nomeUser(i.autorId) + (perfilUser(i.autorId) ? ' (' + PERFIS[perfilUser(i.autorId)] + ')' : '')));

    const acoes = h('div', { class: 'acoes' });
    const extra = h('div', { class: 'lista-pedidos' });

    if (i.status === 'devolvido') {
      acoes.append(h('p', { class: 'texto-suave' }, 'Este objeto já foi devolvido ao dono.'));
    } else if (ehApac(u)) {
      const pedidos = claims.filter((c) => c.itemId === i.id);
      if (pedidos.length) {
        extra.append(h('h4', {}, 'Pedidos de devolução'));
        pedidos.forEach((c) => extra.append(h('div', { class: 'linha-pedido' },
          h('span', {}, nomeUser(c.solicitanteId) + ' · ' + fmt(c.data) + ' · ' + SIT[c.situacao][0]),
          c.situacao === 'aguardando'
            ? h('button', { type: 'button', class: 'botao contorno pequeno', onclick: () => modalAnalise(c.id) }, 'Analisar')
            : null)));
      }
      acoes.append(
        h('button', { type: 'button', class: 'botao contorno', onclick: () => marcarDevolvido(i.id) }, 'Marcar como devolvido'),
        h('button', { type: 'button', class: 'botao contorno perigo', onclick: () => removerItem(i.id) }, 'Remover registro'));
    } else if (i.status === 'achado') {
      if (!u) {
        acoes.append(h('button', { type: 'button', class: 'botao', onclick: () => modalLogin('entrar') }, 'Entrar para pedir a devolução'));
      } else if (podePedirDevolucao(u)) {
        const jaPediu = claims.some((c) => c.itemId === i.id && c.solicitanteId === u.id && c.situacao === 'aguardando');
        acoes.append(jaPediu
          ? h('p', { class: 'texto-suave' }, 'Você já enviou um pedido para este objeto. Aguarde a análise da APAC.')
          : h('button', { type: 'button', class: 'botao', onclick: () => modalPedido(i.id) }, 'É meu! Pedir devolução'));
      }
    } else if (i.status === 'procurado') {
      acoes.append(h('p', { class: 'texto-suave' }, 'Achou este objeto? Entregue na APAC e registre em "Achei um objeto".'));
    }

    abrirModal(i.nome, fotoEl(i, true), dados, extra, acoes);
  }

  /* ---------- Pedido de devolução (aluno/professor) ---------- */
  function modalPedido(itemId) {
    const u = usuarioAtual();
    const i = items.find((x) => x.id === itemId);
    if (!podePedirDevolucao(u) || !i || i.status !== 'achado') return;
    const msg = h('p', { class: 'msg-erro', role: 'alert' });
    const txt = h('textarea', { name: 'mensagem', rows: '4', maxlength: '400', placeholder: 'Descreva algo que só o dono saberia: conteúdo, marcas, cor exata, onde perdeu...' });
    const form = h('form', { class: 'formulario', novalidate: true },
      h('p', { class: 'texto-suave' }, i.codigo + ' · ' + i.nome),
      h('label', {}, 'Como provar que é seu?', txt),
      msg,
      h('button', { type: 'submit', class: 'botao' }, 'Enviar pedido'));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const m = txt.value.trim();
      if (m.length < 10) { msg.textContent = 'Explique um pouco mais (mínimo de 10 caracteres).'; return; }
      if (claims.some((c) => c.itemId === i.id && c.solicitanteId === u.id && c.situacao === 'aguardando')) { msg.textContent = 'Você já tem um pedido aguardando.'; return; }
      claims.push({ id: uid(), itemId: i.id, solicitanteId: u.id, mensagem: m, data: hojeISO(), criadoEm: Date.now(), situacao: 'aguardando', analisadoPor: null, obs: '' });
      if (!salvar()) { claims.pop(); msg.textContent = 'Não foi possível salvar o pedido.'; return; }
      fecharModal(); renderTudo();
      toast('Pedido enviado! Acompanhe em "Devoluções".');
      $('#devolucoes').scrollIntoView({ behavior: 'smooth' });
    });
    abrirModal('Pedir devolução', form);
  }

  /* ---------- Análise (somente APAC) ---------- */
  function modalAnalise(claimId) {
    const u = usuarioAtual();
    if (!ehApac(u)) { toast('Apenas a APAC pode analisar pedidos.'); return; }
    const c = claims.find((x) => x.id === claimId);
    const i = c && items.find((x) => x.id === c.itemId);
    if (!c || !i) return;
    const obs = h('textarea', { rows: '3', maxlength: '300', placeholder: 'Ex.: conferiu o conteúdo da mochila, documento apresentado...' });
    obs.value = c.obs || '';
    const msg = h('p', { class: 'msg-erro', role: 'alert' });
    const pendente = c.situacao === 'aguardando';

    const dados = h('dl', { class: 'dados' },
      par('Objeto', i.codigo + ' · ' + i.nome), par('Local achado', i.local + ' · ' + fmtLongo(i.data)),
      par('Descrição', i.descricao || '—'),
      par('Solicitante', nomeUser(c.solicitanteId) + ' (' + (PERFIS[perfilUser(c.solicitanteId)] || '—') + ')'),
      par('Pedido em', fmtLongo(c.data)), par('Justificativa', c.mensagem),
      par('Situação', h('span', { class: 'status ' + SIT[c.situacao][1] }, SIT[c.situacao][0])));
    if (!pendente && c.analisadoPor) dados.append(...par('Analisado por', nomeUser(c.analisadoPor)));

    const botoes = pendente
      ? h('div', { class: 'acoes' },
        h('button', { type: 'button', class: 'botao', onclick: () => decidir(c.id, true) }, 'Aprovar devolução'),
        h('button', { type: 'button', class: 'botao contorno perigo', onclick: () => decidir(c.id, false) }, 'Recusar pedido'))
      : null;

    function decidir(id, aprovar) {
      if (!ehApac(usuarioAtual())) return;
      const claim = claims.find((x) => x.id === id);
      const item = claim && items.find((x) => x.id === claim.itemId);
      if (!claim || !item || claim.situacao !== 'aguardando') return;
      const o = obs.value.trim();
      if (!aprovar && o.length < 3) { msg.textContent = 'Escreva o motivo da recusa.'; return; }
      claim.situacao = aprovar ? 'aprovado' : 'recusado';
      claim.analisadoPor = usuarioAtual().id;
      claim.obs = o;
      if (aprovar) {
        item.status = 'devolvido';
        item.devolvidoPara = claim.solicitanteId;
        claims.forEach((x) => {
          if (x.itemId === item.id && x.id !== claim.id && x.situacao === 'aguardando') {
            x.situacao = 'recusado'; x.analisadoPor = usuarioAtual().id; x.obs = 'Objeto entregue a outro solicitante.';
          }
        });
      }
      salvar(); fecharModal(); renderTudo();
      toast(aprovar ? 'Devolução aprovada. Objeto marcado como devolvido.' : 'Pedido recusado.');
    }

    abrirModal('Analisar pedido', fotoEl(i, true), dados,
      pendente ? h('label', { class: 'formulario' }, 'Observação da APAC', obs) : (c.obs ? h('p', { class: 'nota' }, 'Observação: ' + c.obs) : null),
      msg, botoes);
  }

  // Aluno/professor veem só o resultado do próprio pedido
  function modalDetalhePedido(claimId) {
    const c = claims.find((x) => x.id === claimId);
    const i = c && items.find((x) => x.id === c.itemId);
    const u = usuarioAtual();
    if (!c || !i || !u) return;
    if (ehApac(u)) { modalAnalise(claimId); return; }
    if (c.solicitanteId !== u.id) return;
    abrirModal('Seu pedido', h('dl', { class: 'dados' },
      par('Objeto', i.codigo + ' · ' + i.nome), par('Pedido em', fmtLongo(c.data)),
      par('Sua justificativa', c.mensagem),
      par('Situação', h('span', { class: 'status ' + SIT[c.situacao][1] }, SIT[c.situacao][0])),
      par('Resposta da APAC', c.obs || (c.situacao === 'aguardando' ? 'Ainda não analisado.' : '—'))));
  }

  /* ---------- Ações da APAC ---------- */
  function marcarDevolvido(id) {
    if (!ehApac(usuarioAtual())) { toast('Apenas a APAC pode alterar o status.'); return; }
    const i = items.find((x) => x.id === id);
    if (!i) return;
    i.status = 'devolvido';
    salvar(); fecharModal(); renderTudo();
    toast('Objeto marcado como devolvido.');
  }

  function removerItem(id) {
    if (!ehApac(usuarioAtual())) { toast('Apenas a APAC pode remover registros.'); return; }
    if (!window.confirm('Remover este registro e os pedidos ligados a ele?')) return;
    items = items.filter((x) => x.id !== id);
    claims = claims.filter((c) => c.itemId !== id);
    salvar(); fecharModal(); renderTudo();
    toast('Registro removido.');
  }

  /* ---------- Tabela de devoluções ---------- */
  function renderDevolucoes() {
    const u = usuarioAtual();
    const tabela = $('#tabela-dev');
    const tbody = $('#tbody-dev');
    const info = $('#dev-info');
    if (!u) {
      info.textContent = 'Entre na sua conta para acompanhar os pedidos de devolução.';
      tabela.hidden = true; tbody.replaceChildren();
      return;
    }
    tabela.hidden = false;
    info.textContent = ehApac(u)
      ? 'Você é da APAC: analise os pedidos e aprove ou recuse.'
      : 'Acompanhe os seus pedidos de retirada.';
    const lista = claims.filter((c) => ehApac(u) || c.solicitanteId === u.id)
      .sort((a, b) => (a.situacao === 'aguardando' ? 0 : 1) - (b.situacao === 'aguardando' ? 0 : 1) || b.criadoEm - a.criadoEm);
    if (!lista.length) {
      tbody.replaceChildren(h('tr', {}, h('td', { colspan: '6', class: 'vazio' }, 'Nenhum pedido por aqui ainda.')));
      return;
    }
    tbody.replaceChildren(...lista.map((c) => {
      const i = items.find((x) => x.id === c.itemId) || { codigo: '—', nome: 'Objeto removido' };
      const apac = ehApac(u);
      const analisar = apac && c.situacao === 'aguardando';
      return h('tr', {},
        h('td', {}, i.codigo),
        h('td', {}, i.nome),
        h('td', {}, apac ? nomeUser(c.solicitanteId) + ' (' + (PERFIS[perfilUser(c.solicitanteId)] || '—') + ')' : 'Você'),
        h('td', {}, fmt(c.data)),
        h('td', {}, h('span', { class: 'status ' + SIT[c.situacao][1] }, SIT[c.situacao][0])),
        h('td', {}, h('button', {
          type: 'button', class: analisar ? 'botao contorno pequeno' : 'link-botao',
          onclick: () => (apac ? modalAnalise(c.id) : modalDetalhePedido(c.id))
        }, analisar ? 'Analisar' : 'Ver detalhes')));
    }));
  }

  /* ---------- Equipe APAC ---------- */
  function renderApac() {
    const u = usuarioAtual();
    const visivel = ehApac(u);
    $('#apac').hidden = !visivel;
    $('#nav-apac').hidden = !visivel;
    if (!visivel) return;
    $('#lista-apac').replaceChildren(...users.filter((x) => x.perfil === 'apac')
      .map((x) => h('li', {}, h('strong', {}, x.nome), ' · ' + x.email)));
  }

  async function cadastrarApac(e) {
    e.preventDefault();
    const msg = $('#msg-apac');
    if (!ehApac(usuarioAtual())) { msg.textContent = 'Apenas a APAC pode cadastrar servidores.'; return; }
    const f = new FormData(e.target);
    const nome = String(f.get('nome')).trim();
    const email = String(f.get('email')).trim().toLowerCase();
    const senha = String(f.get('senha'));
    if (nome.length < 3) { msg.textContent = 'Informe o nome.'; return; }
    if (!/^\S+@\S+\.\S+$/.test(email)) { msg.textContent = 'E-mail inválido.'; return; }
    if (senha.length < 6) { msg.textContent = 'A senha precisa de pelo menos 6 caracteres.'; return; }
    if (users.some((x) => x.email === email)) { msg.textContent = 'Já existe uma conta com esse e-mail.'; return; }
    users.push({ id: uid(), nome, email, perfil: 'apac', hash: await hash(senha) });
    salvar(); e.target.reset(); msg.textContent = ''; renderApac();
    toast('Servidor da APAC cadastrado.');
  }

  /* ---------- Formulário de postagem ---------- */
  function mostrarPreview() {
    const img = $('#preview-foto');
    img.hidden = !fotoData;
    if (fotoData) img.src = fotoData;
    $('#area-foto-texto').textContent = fotoData ? 'Toque para trocar a foto' : 'Arraste uma foto aqui ou toque para escolher';
  }

  function lerFoto(file) {
    if (!file || !file.type.startsWith('image/')) { toast('Escolha um arquivo de imagem.'); return; }
    const rd = new FileReader();
    rd.onload = () => {
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, 800 / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * k);
        c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        fotoData = c.toDataURL('image/jpeg', 0.75);
        mostrarPreview();
      };
      img.onerror = () => toast('Não consegui abrir essa imagem.');
      img.src = rd.result;
    };
    rd.readAsDataURL(file);
  }

  function resetForm() {
    $('#form-postar').reset();
    $('#post-data').value = hojeISO();
    fotoData = null; $('#arquivo').value = '';
    mostrarPreview();
  }

  function publicar(e) {
    e.preventDefault();
    const u = usuarioAtual();
    if (!podePublicar(u)) { toast('Entre na sua conta para publicar.'); modalLogin('entrar'); return; }
    const f = new FormData(e.target);
    const nome = String(f.get('nome')).trim();
    const categoria = String(f.get('categoria'));
    const local = String(f.get('local'));
    const data = String(f.get('data'));
    if (nome.length < 3) { toast('Informe o nome do objeto.'); return; }
    if (!CATEGORIAS.includes(categoria) || !LOCAIS.includes(local)) { toast('Escolha categoria e local.'); return; }
    if (!data || data > hojeISO()) { toast('Informe uma data válida (não pode ser futura).'); return; }
    if (tipoForm === 'achado' && !fotoData) { toast('Envie uma foto do objeto encontrado.'); return; }
    const item = {
      id: uid(), codigo: proxCodigo(), nome, categoria, local, data,
      descricao: String(f.get('descricao')).trim(), foto: fotoData, emoji: null,
      status: tipoForm, autorId: u.id, criadoEm: Date.now()
    };
    items.push(item);
    if (!salvar()) { items.pop(); toast('Armazenamento cheio. Tente uma foto menor ou remova registros.'); return; }
    resetForm(); renderTudo();
    toast(tipoForm === 'achado' ? 'Objeto publicado! Entregue-o na APAC.' : 'Registro publicado.');
    $('#achados').scrollIntoView({ behavior: 'smooth' });
  }

  function definirTipo(tipo) {
    tipoForm = tipo;
    $$('#tabs-tipo button').forEach((b) => {
      const ativo = b.dataset.tipo === tipo;
      b.classList.toggle('ativo', ativo);
      b.setAttribute('aria-pressed', ativo);
    });
    $('#btn-publicar').textContent = tipo === 'achado' ? 'Publicar achado' : 'Publicar objeto perdido';
    $('#area-foto-texto').textContent = fotoData ? 'Toque para trocar a foto'
      : (tipo === 'achado' ? 'Foto obrigatória: arraste aqui ou toque para escolher' : 'Foto opcional: arraste aqui ou toque para escolher');
  }

  /* ---------- Cabeçalho / aviso ---------- */
  function renderUsuario() {
    const box = $('#area-usuario');
    const u = usuarioAtual();
    box.replaceChildren(...(u
      ? [h('span', { class: 'usuario-nome' }, u.nome.split(' ')[0], h('small', {}, PERFIS[u.perfil])),
        h('button', { type: 'button', class: 'botao contorno pequeno', onclick: sair }, 'Sair')]
      : [h('button', { type: 'button', class: 'botao contorno pequeno', onclick: () => modalLogin('entrar') }, 'Entrar')]));
  }

  function renderAviso() {
    const u = usuarioAtual();
    const el = $('#aviso-login');
    el.replaceChildren(...(u
      ? ['Publicando como ', h('strong', {}, u.nome), ' (' + PERFIS[u.perfil] + ').']
      : ['Para publicar ou pedir devolução, ',
        h('button', { type: 'button', class: 'link-botao', onclick: () => modalLogin('entrar') }, 'entre na sua conta'),
        ' ou ',
        h('button', { type: 'button', class: 'link-botao', onclick: () => modalLogin('cadastro') }, 'crie uma'), '.']));
  }

  function renderTudo() {
    renderUsuario(); renderAviso(); renderCartoes(); renderDevolucoes(); renderApac();
  }

  /* ---------- Eventos ---------- */
  function preencherSelect(sel, lista, primeira) {
    sel.replaceChildren(...(primeira ? [h('option', { value: '' }, primeira)] : []),
      ...lista.map((x) => h('option', { value: x }, x)));
  }

  function ligarEventos() {
    preencherSelect($('#busca-categoria'), CATEGORIAS, 'Todas as categorias');
    preencherSelect($('#busca-local'), LOCAIS, 'Todos os locais');
    preencherSelect($('#post-categoria'), CATEGORIAS);
    preencherSelect($('#post-local'), LOCAIS);
    $('#post-data').max = hojeISO();
    $('#post-data').value = hojeISO();

    $('#form-busca').addEventListener('submit', (e) => {
      e.preventDefault();
      renderCartoes();
      $('#achados').scrollIntoView({ behavior: 'smooth' });
    });
    $('#busca-texto').addEventListener('input', (e) => { F.busca = e.target.value; renderCartoes(); });
    $('#busca-categoria').addEventListener('change', (e) => { F.categoria = e.target.value; renderCartoes(); });
    $('#busca-local').addEventListener('change', (e) => { F.local = e.target.value; renderCartoes(); });

    $$('#chips-filtro button').forEach((b) => b.addEventListener('click', () => {
      F.chip = b.dataset.chip;
      $$('#chips-filtro button').forEach((x) => {
        x.classList.toggle('ativo', x === b);
        x.setAttribute('aria-pressed', x === b);
      });
      renderCartoes();
    }));
    $('#btn-ver-todos').addEventListener('click', () => { F.verTodos = !F.verTodos; renderCartoes(); });

    $('#btn-postar').addEventListener('click', (e) => {
      if (!podePublicar(usuarioAtual())) { e.preventDefault(); modalLogin('entrar'); }
    });
    $$('#tabs-tipo button').forEach((b) => b.addEventListener('click', () => definirTipo(b.dataset.tipo)));
    $('#form-postar').addEventListener('submit', publicar);
    $('#form-apac').addEventListener('submit', cadastrarApac);

    const area = $('#area-foto');
    $('#arquivo').addEventListener('change', (e) => lerFoto(e.target.files[0]));
    ['dragenter', 'dragover'].forEach((ev) => area.addEventListener(ev, (e) => { e.preventDefault(); area.classList.add('arrastando'); }));
    ['dragleave', 'drop'].forEach((ev) => area.addEventListener(ev, (e) => { e.preventDefault(); area.classList.remove('arrastando'); }));
    area.addEventListener('drop', (e) => lerFoto(e.dataTransfer.files[0]));

    window.addEventListener('storage', () => { carregar(); renderTudo(); });
    definirTipo('achado');
  }

  async function init() {
    await semear();
    carregar();
    ligarEventos();
    renderTudo();
  }
  init();
})();
