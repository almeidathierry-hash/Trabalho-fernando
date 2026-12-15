(function () {
  'use strict';

  let categorias = [], locais = [];
  const EMOJI = { 'Documentos': '🪪', 'Eletrônicos': '🎧', 'Material escolar': '🎒', 'Roupas': '🧥', 'Chaves': '🔑', 'Outros': '📦' };
  const PERFIS = { aluno: 'Aluno(a)', professor: 'Professor(a)', apac: 'APAC' };
  const STATUS = { achado: 'Achado', procurado: 'Procurado', devolvido: 'Devolvido' };

  const SITUACOES = {
    aguardando: ['Aguardando análise', 'procurado'],
    aprovado: ['Aprovado · devolvido', 'achado'],
    recusado: ['Recusado', 'devolvido']
  };

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const normalizar = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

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
  const dataCurta = (iso) => { const [, m, d] = iso.split('-'); return d + '/' + m; };
  const dataCompleta = (iso) => { const [y, m, d] = iso.split('-'); return d + '/' + m + '/' + y; };

  function h(tag, props = {}, ...filhos) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') e.className = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) e.setAttribute(k, v);
    }
    for (const filho of filhos.flat()) {
      if (filho == null || filho === false) continue;
      e.append(filho.nodeType ? filho : document.createTextNode(filho));
    }
    return e;
  }

  let usuarios = [], objetos = [], pedidos = [], sessao = null;
  const filtros = { chip: 'todos', verTodos: false };
  let tipoForm = 'achado';
  let fotoSelecionada = null;

  async function api(caminho, dados, metodo = 'POST') {
    const opcoes = dados === undefined ? {} : {
      method: metodo,
      headers: { 'Content-Type': 'application/json', 'X-Usuario': String(sessao?.id || 0) },
      body: JSON.stringify(dados)
    };
    const resposta = await fetch('/api/' + caminho, opcoes);
    const json = resposta.headers.get('content-type')?.includes('application/json')
      ? await resposta.json() : null;
    if (!resposta.ok) {
      if (resposta.status === 401 && caminho !== 'login') {
        sessao = null;
        usuarios = [];
        pedidos = [];
        fecharModal();
        renderTudo();
        modalLogin();
      }
      throw new Error(json?.erro || 'Não foi possível completar a operação.');
    }
    return json;
  }

  async function carregar() {
    const dados = await api('dados');
    sessao = dados.usuario;
    usuarios = dados.usuarios;
    objetos = dados.objetos;
    pedidos = dados.pedidos;
  }

  async function enviar(caminho, dados, msg, metodo) {
    try {
      await api(caminho, dados, metodo);
      await carregar();
      return true;
    } catch (erro) {
      const texto = erro instanceof TypeError ? 'Falha na conexão. Tente novamente.' : erro.message;
      if (msg?.isConnected) msg.textContent = texto;
      else toast(texto);
      return false;
    }
  }

  const ehApac = usuario => usuario?.perfil === 'apac';
  const podePublicar = usuario => ehApac(usuario) || podePedirDevolucao(usuario);
  const podePedirDevolucao = usuario => ['aluno', 'professor'].includes(usuario?.perfil);
  const buscarUsuario = id => usuarios.find(usuario => usuario.id === id);
  const nomeUsuario = id => buscarUsuario(id)?.nome || 'Usuário removido';
  const perfilUsuario = id => buscarUsuario(id)?.perfil;

  function identificar(id) {
    const u = buscarUsuario(id);
    return u ? u.nome + ' · ' + u.email + ' (' + PERFIS[u.perfil] + ')' : 'Usuário indisponível';
  }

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
        h('button', { type: 'submit', class: 'botao' }, 'Entrar'));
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
    }
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const botao = form.querySelector('button[type=submit]');
      if (botao.disabled) return;
      botao.disabled = true;
      msg.textContent = '';
      const dados = Object.fromEntries(new FormData(form));
      const ok = await enviar(aba === 'entrar' ? 'login' : 'cadastro', dados, msg);
      botao.disabled = false;
      if (!ok) return;
      if (!sessao) {
        msg.textContent = 'Ative os cookies do site para entrar.';
        return;
      }
      fecharModal();
      renderTudo();
      toast('Bem-vindo(a), ' + sessao.nome.split(' ')[0] + '!');
    });
    abrirModal(aba === 'entrar' ? 'Entrar' : 'Criar conta', abas, form);
  }

  async function sair() {
    if (!await enviar('sair', {})) return;
    limparFormulario();
    fecharModal();
    renderTudo();
    toast('Você saiu da conta.');
  }

  function itensFiltrados() {
    const q = normalizar($('#busca-texto').value);
    const categoria = $('#busca-categoria').value;
    const local = $('#busca-local').value;
    const limite = diasAtras(7);
    return objetos.filter((i) => {
      if (q && !normalizar([i.nome, i.descricao, i.codigo, i.categoria, i.local].join(' ')).includes(q)) return false;
      if (categoria && i.categoria !== categoria) return false;
      if (local && i.local !== local) return false;
      if (filtros.chip === 'achado' && i.status !== 'achado') return false;
      if (filtros.chip === 'procurado' && i.status !== 'procurado') return false;
      if (filtros.chip === '7dias' && i.data < limite) return false;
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
        h('span', { class: 'detalhe' }, i.local + ' · ' + dataCurta(i.data)),
        h('span', { class: 'status ' + i.status }, STATUS[i.status])));
  }

  function renderCartoes() {
    const lista = itensFiltrados();
    const limite = 6;
    const mostrar = filtros.verTodos ? lista : lista.slice(0, limite);
    $('#lista-cartoes').replaceChildren(
      ...(mostrar.length ? mostrar.map(cartao) : [h('p', { class: 'vazio' }, 'Nenhum objeto encontrado com esses filtros.')]));
    $('#contagem').textContent = lista.length
      ? lista.length + (lista.length === 1 ? ' objeto' : ' objetos') + ' · os mais recentes aparecem primeiro.'
      : 'Os mais recentes aparecem primeiro.';
    const btn = $('#btn-ver-todos');
    btn.hidden = lista.length <= limite;
    btn.textContent = filtros.verTodos ? 'Ver menos' : 'Ver todos (' + lista.length + ')';
  }

  const par = (k, v) => [h('dt', {}, k), h('dd', {}, v)];

  function abrirItem(id) {
    const i = objetos.find((x) => x.id === id);
    if (!i) return;
    const u = sessao;

    const dados = h('dl', { class: 'dados' },
      par('Código', i.codigo), par('Situação', h('span', { class: 'status ' + i.status }, STATUS[i.status])),
      par('Categoria', i.categoria), par('Local', i.local), par('Data', dataCompleta(i.data)),
      par('Descrição', i.descricao || '—'));
    if (ehApac(u)) dados.append(...par('Registrado por', identificar(i.autorId)));

    const acoes = h('div', { class: 'acoes' });
    const extra = h('div', { class: 'lista-pedidos' });

    if (i.status === 'devolvido') {
      acoes.append(h('p', { class: 'texto-suave' }, 'Este objeto já foi devolvido ao dono.'));
    } else if (ehApac(u)) {
      const pedidosDoObjeto = pedidos.filter((c) => c.itemId === i.id);
      if (pedidosDoObjeto.length) {
        extra.append(h('h4', {}, 'Pedidos de devolução'));
        pedidosDoObjeto.forEach((c) => extra.append(h('div', { class: 'linha-pedido' },
          h('span', {}, nomeUsuario(c.solicitanteId) + ' · ' + dataCurta(c.data) + ' · ' + SITUACOES[c.situacao][0]),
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
        const jaPediu = pedidos.some((c) => c.itemId === i.id && c.solicitanteId === u.id && c.situacao === 'aguardando');
        acoes.append(jaPediu
          ? h('p', { class: 'texto-suave' }, 'Você já enviou um pedido para este objeto. Aguarde a análise da APAC.')
          : h('button', { type: 'button', class: 'botao', onclick: () => modalPedido(i.id) }, 'É meu! Pedir devolução'));
      }
    } else if (i.status === 'procurado') {
      acoes.append(h('p', { class: 'texto-suave' }, 'Achou este objeto? Entregue na APAC e registre em "Achei um objeto".'));
    }

    abrirModal(i.nome, fotoEl(i, true), dados, extra, acoes);
  }

  function modalPedido(itemId) {
    const u = sessao;
    const i = objetos.find((x) => x.id === itemId);
    if (!podePedirDevolucao(u) || !i || i.status !== 'achado') return;
    const msg = h('p', { class: 'msg-erro', role: 'alert' });
    const txt = h('textarea', { name: 'mensagem', rows: '4', maxlength: '400', placeholder: 'Descreva algo que só o dono saberia: conteúdo, marcas, cor exata, onde perdeu...' });
    const form = h('form', { class: 'formulario', novalidate: true },
      h('p', { class: 'texto-suave' }, i.codigo + ' · ' + i.nome),
      h('label', {}, 'Como provar que é seu?', txt),
      msg,
      h('button', { type: 'submit', class: 'botao' }, 'Enviar pedido'));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const m = txt.value.trim();
      if (m.length < 10) { msg.textContent = 'Explique um pouco mais (mínimo de 10 caracteres).'; return; }
      if (pedidos.some((c) => c.itemId === i.id && c.solicitanteId === u.id && c.situacao === 'aguardando')) { msg.textContent = 'Você já tem um pedido aguardando.'; return; }
      if (!await enviar('objetos/' + i.id + '/pedidos', { mensagem: m }, msg)) return;
      fecharModal();
      renderTudo();
      toast('Pedido enviado! Acompanhe em "Devoluções".');
      $('#devolucoes').scrollIntoView({ behavior: 'smooth' });
    });
    abrirModal('Pedir devolução', form);
  }

  function modalAnalise(pedidoId) {
    const u = sessao;
    if (!ehApac(u)) { toast('Apenas a APAC pode analisar pedidos.'); return; }
    const c = pedidos.find((x) => x.id === pedidoId);
    const i = c && objetos.find((x) => x.id === c.itemId);
    if (!c || !i) return;
    const obs = h('textarea', { rows: '3', maxlength: '300', placeholder: 'Ex.: conferiu o conteúdo da mochila, documento apresentado...' });
    obs.value = c.obs || '';
    const msg = h('p', { class: 'msg-erro', role: 'alert' });
    const pendente = c.situacao === 'aguardando';

    const dados = h('dl', { class: 'dados' },
      par('Objeto', i.codigo + ' · ' + i.nome), par('Local achado', i.local + ' · ' + dataCompleta(i.data)),
      par('Descrição', i.descricao || '—'),
      par('Solicitante', identificar(c.solicitanteId)),
      par('Pedido em', dataCompleta(c.data)), par('Justificativa', c.mensagem),
      par('Situação', h('span', { class: 'status ' + SITUACOES[c.situacao][1] }, SITUACOES[c.situacao][0])));
    if (!pendente && c.analisadoPor) dados.append(...par('Analisado por', nomeUsuario(c.analisadoPor)));

    const botoes = pendente
      ? h('div', { class: 'acoes' },
        h('button', { type: 'button', class: 'botao', onclick: () => decidir(c.id, true) }, 'Aprovar devolução'),
        h('button', { type: 'button', class: 'botao contorno perigo', onclick: () => decidir(c.id, false) }, 'Recusar pedido'))
      : null;

    async function decidir(id, aprovar) {
      if (!await enviar('pedidos/' + id, { aprovar, obs: obs.value.trim() }, msg)) return;
      fecharModal();
      renderTudo();
      toast(aprovar ? 'Devolução aprovada. Objeto marcado como devolvido.' : 'Pedido recusado.');
    }

    abrirModal('Analisar pedido', fotoEl(i, true), dados,
      pendente ? h('label', { class: 'formulario' }, 'Observação da APAC', obs) : (c.obs ? h('p', { class: 'nota' }, 'Observação: ' + c.obs) : null),
      msg, botoes);
  }

  function modalDetalhePedido(pedidoId) {
    const c = pedidos.find((x) => x.id === pedidoId);
    const i = c && objetos.find((x) => x.id === c.itemId);
    const u = sessao;
    if (!c || !i || !u) return;
    if (ehApac(u)) { modalAnalise(pedidoId); return; }
    if (c.solicitanteId !== u.id) return;
    abrirModal('Seu pedido', h('dl', { class: 'dados' },
      par('Objeto', i.codigo + ' · ' + i.nome), par('Pedido em', dataCompleta(c.data)),
      par('Sua justificativa', c.mensagem),
      par('Situação', h('span', { class: 'status ' + SITUACOES[c.situacao][1] }, SITUACOES[c.situacao][0])),
      par('Resposta da APAC', c.obs || (c.situacao === 'aguardando' ? 'Ainda não analisado.' : '—'))));
  }

  async function marcarDevolvido(id) {
    if (!await enviar('objetos/' + id + '/devolver', {})) return;
    fecharModal();
    renderTudo();
    toast('Objeto marcado como devolvido.');
  }

  async function removerItem(id) {
    if (!window.confirm('Remover este registro e os pedidos ligados a ele?')) return;
    if (!await enviar('objetos/' + id, {}, null, 'DELETE')) return;
    fecharModal();
    renderTudo();
    toast('Registro removido.');
  }

  function renderDevolucoes() {
    const u = sessao;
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
    const lista = pedidos.filter((c) => ehApac(u) || c.solicitanteId === u.id)
      .sort((a, b) => (a.situacao === 'aguardando' ? 0 : 1) - (b.situacao === 'aguardando' ? 0 : 1) || b.criadoEm - a.criadoEm);
    if (!lista.length) {
      tbody.replaceChildren(h('tr', {}, h('td', { colspan: '6', class: 'vazio' }, 'Nenhum pedido por aqui ainda.')));
      return;
    }
    tbody.replaceChildren(...lista.map((c) => {
      const i = objetos.find((x) => x.id === c.itemId) || { codigo: '—', nome: 'Objeto removido' };
      const apac = ehApac(u);
      const analisar = apac && c.situacao === 'aguardando';
      return h('tr', {},
        h('td', {}, i.codigo),
        h('td', {}, i.nome),
        h('td', {}, apac ? nomeUsuario(c.solicitanteId) + ' (' + (PERFIS[perfilUsuario(c.solicitanteId)] || '—') + ')' : 'Você'),
        h('td', {}, dataCurta(c.data)),
        h('td', {}, h('span', { class: 'status ' + SITUACOES[c.situacao][1] }, SITUACOES[c.situacao][0])),
        h('td', {}, h('button', {
          type: 'button', class: analisar ? 'botao contorno pequeno' : 'link-botao',
          onclick: () => (apac ? modalAnalise(c.id) : modalDetalhePedido(c.id))
        }, analisar ? 'Analisar' : 'Ver detalhes')));
    }));
  }

  function renderApac() {
    const u = sessao;
    const visivel = ehApac(u);
    $('#apac').hidden = !visivel;
    $('#nav-apac').hidden = !visivel;
    if (!visivel) return;
    $('#lista-apac').replaceChildren(...usuarios.filter((x) => x.perfil === 'apac')
      .map((x) => h('li', {}, h('strong', {}, x.nome), ' · ' + x.email)));
  }

  async function cadastrarApac(e) {
    e.preventDefault();
    const msg = $('#msg-apac');
    if (!await enviar('apac', Object.fromEntries(new FormData(e.target)), msg)) return;
    e.target.reset(); msg.textContent = ''; renderApac();
    toast('Servidor da APAC cadastrado.');
  }

  function mostrarPreview() {
    const img = $('#preview-foto');
    img.hidden = !fotoSelecionada;
    if (fotoSelecionada) img.src = fotoSelecionada;
    const tipo = tipoForm === 'achado' ? 'obrigatória' : 'opcional';
    $('#area-foto-texto').textContent = fotoSelecionada
      ? 'Toque para trocar a foto'
      : 'Foto ' + tipo + ': arraste aqui ou toque para escolher';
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
        fotoSelecionada = c.toDataURL('image/jpeg', 0.75);
        mostrarPreview();
      };
      img.onerror = () => toast('Não consegui abrir essa imagem.');
      img.src = rd.result;
    };
    rd.readAsDataURL(file);
  }

  function limparFormulario() {
    $('#form-postar').reset();
    $('#post-data').value = hojeISO();
    fotoSelecionada = null; $('#arquivo').value = '';
    mostrarPreview();
  }

  async function publicar(e) {
    e.preventDefault();
    const u = sessao;
    if (!podePublicar(u)) { toast('Entre na sua conta para publicar.'); modalLogin('entrar'); return; }
    const f = new FormData(e.target);
    const nome = String(f.get('nome')).trim();
    const categoria = String(f.get('categoria'));
    const local = String(f.get('local'));
    const data = String(f.get('data'));
    if (nome.length < 3) { toast('Informe o nome do objeto.'); return; }
    if (!categorias.includes(categoria) || !locais.includes(local)) { toast('Escolha categoria e local.'); return; }
    if (!data || data > hojeISO()) { toast('Informe uma data válida (não pode ser futura).'); return; }
    if (tipoForm === 'achado' && !fotoSelecionada) { toast('Envie uma foto do objeto encontrado.'); return; }
    const botao = $('#btn-publicar');
    if (botao.disabled) return;
    botao.disabled = true;
    const ok = await enviar('objetos', {
      nome, categoria, local, data, descricao: f.get('descricao'), foto: fotoSelecionada, status: tipoForm
    });
    botao.disabled = false;
    if (!ok) return;
    $('#form-busca').reset();
    $('#limpar-local').hidden = true;
    selecionarFiltro('todos');
    limparFormulario();
    renderTudo();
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
    mostrarPreview();
  }

  function renderUsuario() {
    const box = $('#area-usuario');
    const u = sessao;
    box.replaceChildren(...(u
      ? [h('span', { class: 'usuario-nome' }, u.nome.split(' ')[0], h('small', {}, PERFIS[u.perfil])),
        h('button', { type: 'button', class: 'botao contorno pequeno', onclick: sair }, 'Sair')]
      : [h('button', { type: 'button', class: 'botao contorno pequeno', onclick: () => modalLogin('entrar') }, 'Entrar')]));
  }

  function renderAviso() {
    const u = sessao;
    $('#form-postar').hidden = !podePublicar(u);
    $('#tabs-tipo').hidden = !podePublicar(u);
    const el = $('#aviso-login');
    el.replaceChildren(...(u
      ? ['Publicando como ', h('strong', {}, u.nome), ' (' + PERFIS[u.perfil] + ').']
      : ['Para publicar ou pedir devolução, ',
        h('button', { type: 'button', class: 'link-botao', onclick: () => modalLogin('entrar') }, 'entre na sua conta'),
        ' ou ',
        h('button', { type: 'button', class: 'link-botao', onclick: () => modalLogin('cadastro') }, 'crie uma'), '.']));
  }

  function renderTudo() {
    renderUsuario();
    renderAviso();
    renderCartoes();
    renderDevolucoes();
    renderApac();
  }

  function preencherSelect(sel, lista, primeira) {
    sel.replaceChildren(...(primeira ? [h('option', { value: '' }, primeira)] : []),
      ...lista.map((x) => h('option', { value: x }, x)));
  }

  function selecionarFiltro(chip) {
    filtros.chip = chip;
    $$('#chips-filtro button').forEach(botao => {
      const ativo = botao.dataset.chip === chip;
      botao.classList.toggle('ativo', ativo);
      botao.setAttribute('aria-pressed', ativo);
    });
  }

  function ligarEventos() {
    preencherSelect($('#busca-categoria'), categorias, 'Todas as categorias');
    preencherSelect($('#busca-local'), locais, 'Local');
    preencherSelect($('#post-categoria'), categorias);
    preencherSelect($('#post-local'), locais, 'Selecione o local');
    for (const seletor of [$('#post-local'), $('#busca-local')]) {
      seletor.options[0].disabled = true;
      seletor.options[0].defaultSelected = true;
      seletor.selectedIndex = 0;
    }
    $('#post-data').max = hojeISO();
    $('#post-data').value = hojeISO();

    $('#form-busca').addEventListener('submit', (e) => {
      e.preventDefault();
      renderCartoes();
      $('#achados').scrollIntoView({ behavior: 'smooth' });
    });
    $('#busca-texto').addEventListener('input', renderCartoes);
    $('#busca-categoria').addEventListener('change', renderCartoes);
    $('#busca-local').addEventListener('change', () => {
      $('#limpar-local').hidden = false;
      renderCartoes();
    });
    $('#limpar-local').addEventListener('click', () => {
      $('#busca-local').selectedIndex = 0;
      $('#limpar-local').hidden = true;
      renderCartoes();
    });

    $$('#chips-filtro button').forEach(botao => {
      botao.addEventListener('click', () => {
        selecionarFiltro(botao.dataset.chip);
        renderCartoes();
      });
    });
    $('#btn-ver-todos').addEventListener('click', () => { filtros.verTodos = !filtros.verTodos; renderCartoes(); });

    $$('a[href="#postar"]').forEach(link => link.addEventListener('click', (e) => {
      if (!podePublicar(sessao)) { e.preventDefault(); modalLogin('entrar'); }
    }));
    $$('#tabs-tipo button').forEach((b) => b.addEventListener('click', () => definirTipo(b.dataset.tipo)));
    $('#form-postar').addEventListener('submit', publicar);
    $('#form-apac').addEventListener('submit', cadastrarApac);

    const area = $('#area-foto');
    $('#arquivo').addEventListener('change', (e) => lerFoto(e.target.files[0]));
    ['dragenter', 'dragover'].forEach((ev) => area.addEventListener(ev, (e) => { e.preventDefault(); area.classList.add('arrastando'); }));
    ['dragleave', 'drop'].forEach((ev) => area.addEventListener(ev, (e) => { e.preventDefault(); area.classList.remove('arrastando'); }));
    area.addEventListener('drop', (e) => lerFoto(e.dataTransfer.files[0]));

    definirTipo('achado');
  }

  async function iniciar() {
    try {
      const [catalogo] = await Promise.all([api('catalogo'), carregar()]);
      categorias = catalogo.categorias;
      locais = catalogo.locais;
      ligarEventos();
      renderTudo();
    } catch {
      $('#aviso-login').textContent = 'Não foi possível carregar o site. Atualize a página.';
      toast('Falha ao carregar os dados. Atualize a página.');
    }
  }
  iniciar();
})();
