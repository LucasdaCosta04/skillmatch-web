/**
 * Camada de interface do SkillMatch Web.
 *
 * Responsabilidade exclusiva: ler e escrever no DOM. Não contém regra de
 * negócio nem acesso a rede/armazenamento.
 *
 * Segurança (docs/arquitetura.md, 9.1): todo dado dinâmico é inserido com
 * `createElement` + `textContent`. `innerHTML` nunca é usado; containers são
 * esvaziados com `replaceChildren()`. Classes CSS dinâmicas vêm apenas de
 * mapas fixos deste módulo.
 *
 * @module ui
 */

import { VagaFrontEnd } from "./motor.js";

/** Campos do formulário, na ordem de exibição (foco no primeiro inválido). */
const CAMPOS = ["nome", "area", "experienciaMeses", "habilidades"];

const ROTULO_MODALIDADE = Object.freeze({ remoto: "Remoto", hibrido: "Híbrido", presencial: "Presencial" });
const ROTULO_SENIORIDADE = Object.freeze({ junior: "Júnior", estagio: "Estágio" });
const CLASSE_BADGE = Object.freeze({ Alta: "badge--alta", "Média": "badge--media", Baixa: "badge--baixa" });
const CLASSES_ESTADO = ["estado--carregando", "estado--vazio", "estado--erro"];

const formatadorBRL = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  maximumFractionDigits: 0,
});

// ---------------------------------------------------------------------------
// Referências do DOM
// ---------------------------------------------------------------------------

/**
 * Busca um elemento obrigatório pelo id. Falha cedo e de forma explícita se
 * o contrato com o `index.html` (seção 10.2) for quebrado.
 *
 * @param {string} id
 * @returns {HTMLElement}
 */
function obter(id) {
  const elemento = document.getElementById(id);
  if (!elemento) throw new Error(`Elemento obrigatório ausente: #${id}`);
  return elemento;
}

/** Elementos usados pelo orquestrador para registrar eventos. */
export const elementos = Object.freeze({
  form: /** @type {HTMLFormElement} */ (obter("form-perfil")),
  btnLimpar: obter("btn-limpar"),
  btnTema: obter("btn-tema"),
  filtroModalidade: /** @type {HTMLSelectElement} */ (obter("filtro-modalidade")),
  ordenacao: /** @type {HTMLSelectElement} */ (obter("ordenacao")),
  listaAbas: obter("abas"),
});

/**
 * Abas na ordem visual (usada na navegação por setas). Cada aba aponta o
 * painel que controla via `aria-controls`.
 * @type {ReadonlyArray<{nome: "perfil" | "vagas", aba: HTMLElement, painel: HTMLElement}>}
 */
export const ABAS = Object.freeze(
  /** @type {const} */ (["perfil", "vagas"]).map((nome) => {
    const aba = obter(`aba-${nome}`);
    return Object.freeze({ nome, aba, painel: obter(/** @type {string} */ (aba.getAttribute("aria-controls"))) });
  }),
);

const estadoVagas = obter("estado-vagas");
const listaVagas = obter("lista-vagas");
const resumo = obter("resumo");
const tituloResumo = obter("titulo-resumo");
const resumoMelhor = obter("resumo-melhor");
const resumoRecomendacao = obter("resumo-recomendacao");
const contadorAnalises = obter("contador-analises");
const formAlerta = obter("form-alerta");

// ---------------------------------------------------------------------------
// Utilitários de criação segura
// ---------------------------------------------------------------------------

/**
 * Cria um elemento com classes e texto (sempre via `textContent`).
 *
 * @param {string} tag
 * @param {string[]} [classes]
 * @param {string} [texto]
 * @returns {HTMLElement}
 */
function criar(tag, classes = [], texto) {
  const elemento = document.createElement(tag);
  if (classes.length) elemento.classList.add(...classes);
  if (texto !== undefined) elemento.textContent = texto;
  return elemento;
}

/**
 * Formata a faixa salarial em BRL; `null` = "A combinar".
 * @param {{min: number, max: number} | null} salario
 * @returns {string}
 */
export function formatarSalario(salario) {
  if (!salario) return "A combinar";
  const { min, max } = salario;
  return min === max
    ? formatadorBRL.format(min)
    : `${formatadorBRL.format(min)} – ${formatadorBRL.format(max)}`;
}

/**
 * Cria o badge de classificação (sempre com texto, nunca só cor).
 * @param {"Alta" | "Média" | "Baixa"} classificacao
 * @returns {HTMLElement}
 */
function criarBadge(classificacao) {
  const classe = CLASSE_BADGE[classificacao] ?? CLASSE_BADGE.Baixa;
  return criar("span", ["badge", classe], `Compatibilidade ${classificacao.toLowerCase()}`);
}

/**
 * Cria a lista de tags de habilidades ou um texto de "nenhuma".
 * @param {string} titulo
 * @param {string[]} habilidades
 * @param {"tag--encontrada" | "tag--faltante"} variante
 * @param {string} textoVazio
 * @returns {HTMLElement}
 */
function criarSecaoTags(titulo, habilidades, variante, textoVazio) {
  const secao = criar("div", ["card__secao"]);
  secao.append(criar("p", ["card__subtitulo"], `${titulo} (${habilidades.length})`));

  if (habilidades.length === 0) {
    secao.append(criar("p", ["card__empresa"], textoVazio));
    return secao;
  }

  const lista = criar("ul", ["tags"]);
  lista.append(...habilidades.map((habilidade) => criar("li", ["tag", variante], habilidade)));
  secao.append(lista);
  return secao;
}

/**
 * Cria o card de uma vaga analisada.
 *
 * @param {import("./motor.js").Resultado} resultado
 * @param {boolean} destaque Se é a vaga mais compatível do filtro atual.
 * @returns {HTMLLIElement}
 */
function criarCard(resultado, destaque) {
  const { vaga, percentual, classificacao, encontradas, faltantes } = resultado;

  const item = /** @type {HTMLLIElement} */ (criar("li"));
  const card = criar("article", destaque ? ["card", "card--destaque"] : ["card"]);
  card.setAttribute("aria-labelledby", `vaga-${vaga.id}`);

  if (destaque) card.append(criar("span", ["card__selo"], "Melhor compatibilidade"));

  // Topo: título, empresa e percentual.
  const topo = criar("div", ["card__topo"]);
  const titulos = criar("div", ["card__titulos"]);
  const titulo = criar("h3", ["card__titulo"], vaga.titulo);
  titulo.id = `vaga-${vaga.id}`;
  titulos.append(titulo, criar("p", ["card__empresa"], vaga.empresa));

  const percentualEl = criar("p", ["card__percentual", "percentual"], `${percentual}%`);
  percentualEl.append(criar("span", ["visualmente-oculto"], " de compatibilidade"));
  topo.append(titulos, percentualEl);

  // Medidor visual (decorativo: o valor já está em texto).
  const medidor = criar("div", ["medidor"]);
  medidor.setAttribute("aria-hidden", "true");
  const barra = criar("div", ["medidor__barra"]);
  barra.style.width = `${Math.min(100, Math.max(0, percentual))}%`;
  medidor.append(barra);

  // Metadados.
  const meta = criar("ul", ["card__meta"]);
  const itensMeta = [
    criarBadge(classificacao),
    criar("span", [], ROTULO_MODALIDADE[vaga.modalidade] ?? vaga.modalidade),
    criar("span", [], ROTULO_SENIORIDADE[vaga.senioridade] ?? vaga.senioridade),
    criar("span", [], vaga.localizacao),
    criar("span", ["salario"], formatarSalario(vaga.salario)),
  ];
  if (vaga instanceof VagaFrontEnd && vaga.stackPrincipal) {
    itensMeta.push(criar("span", [], `Stack principal: ${vaga.stackPrincipal} (peso 2)`));
  }
  meta.append(
    ...itensMeta.map((conteudo) => {
      const li = criar("li");
      li.append(conteudo);
      return li;
    }),
  );

  card.append(
    topo,
    medidor,
    meta,
    criarSecaoTags("Você já tem", encontradas, "tag--encontrada", "Nenhum requisito atendido ainda."),
    criarSecaoTags("Falta estudar", faltantes, "tag--faltante", "Você atende a todos os requisitos."),
  );
  item.append(card);
  return item;
}

// ---------------------------------------------------------------------------
// Estados da área de resultados (RF14)
// ---------------------------------------------------------------------------

/**
 * Prepara o container de estado com a classe indicada.
 * @param {"estado--carregando" | "estado--vazio" | "estado--erro" | null} classe
 */
function prepararEstado(classe) {
  estadoVagas.classList.remove(...CLASSES_ESTADO);
  if (classe) estadoVagas.classList.add(classe);
  estadoVagas.setAttribute("aria-busy", String(classe === "estado--carregando"));
  estadoVagas.replaceChildren();
}

/** Estado "carregando": texto para leitores de tela + skeletons. */
export function renderizarCarregando() {
  prepararEstado("estado--carregando");
  listaVagas.replaceChildren();

  const skeleton = criar("div", ["skeleton"]);
  skeleton.setAttribute("aria-hidden", "true");
  skeleton.append(criar("div", ["skeleton__card"]), criar("div", ["skeleton__card"]), criar("div", ["skeleton__card"]));

  estadoVagas.append(criar("p", ["visualmente-oculto"], "Carregando vagas..."), skeleton);
}

/**
 * Estado "vazio" com ação opcional.
 *
 * @param {Object} opcoes
 * @param {string} opcoes.titulo
 * @param {string} [opcoes.texto]
 * @param {{rotulo: string, aoClicar: () => void}} [opcoes.acao]
 */
export function renderizarVazio({ titulo, texto, acao }) {
  prepararEstado("estado--vazio");
  listaVagas.replaceChildren();

  estadoVagas.append(criar("p", ["estado__titulo"], titulo));
  if (texto) estadoVagas.append(criar("p", ["estado__texto"], texto));
  if (acao) {
    const botao = criar("button", ["botao", "botao--secundario"], acao.rotulo);
    botao.type = "button";
    botao.addEventListener("click", acao.aoClicar, { once: true });
    estadoVagas.append(botao);
  }
}

/**
 * Estado "erro" com botão "Tentar novamente".
 *
 * @param {string} mensagem Texto amigável (vindo de `dados.js`).
 * @param {() => void} aoTentarNovamente
 */
export function renderizarErro(mensagem, aoTentarNovamente) {
  prepararEstado("estado--erro");
  listaVagas.replaceChildren();

  const botao = criar("button", ["botao", "botao--secundario"], "Tentar novamente");
  botao.type = "button";
  botao.addEventListener("click", aoTentarNovamente, { once: true });

  estadoVagas.append(
    criar("p", ["estado__titulo"], "Não foi possível carregar as vagas"),
    criar("p", ["estado__texto"], mensagem),
    botao,
  );
}

/**
 * Estado "sucesso": renderiza os cards. A primeira vaga marcada com
 * `idDestaque` recebe o destaque visual.
 *
 * @param {import("./motor.js").Resultado[]} resultados Já filtrados e ordenados.
 * @param {string | null} idDestaque
 */
export function renderizarVagas(resultados, idDestaque) {
  prepararEstado(null);
  const total = resultados.length;
  estadoVagas.append(
    criar("p", ["visualmente-oculto"], `${total} ${total === 1 ? "vaga exibida" : "vagas exibidas"}.`),
  );
  listaVagas.replaceChildren(...resultados.map((r) => criarCard(r, r.vaga.id === idDestaque)));
}

// ---------------------------------------------------------------------------
// Resumo (melhor vaga, recomendação e contador)
// ---------------------------------------------------------------------------

/**
 * Exibe o painel de resumo.
 *
 * @param {Object} dados
 * @param {string} dados.nome Nome/apelido para a saudação.
 * @param {import("./motor.js").Resultado | null} dados.melhor
 * @param {{habilidade: string, frequencia: number}[]} dados.recomendacoes
 * @param {number} dados.totalAnalises
 */
export function renderizarResumo({ nome, melhor, recomendacoes, totalAnalises }) {
  tituloResumo.textContent = `Resumo da análise de ${nome}`;

  if (melhor) {
    resumoMelhor.replaceChildren(
      criar("span", [], melhor.vaga.titulo),
      criar("span", ["card__empresa"], melhor.vaga.empresa),
      criar("span", ["percentual"], `${melhor.percentual}%`),
      criarBadge(melhor.classificacao),
    );
  } else {
    resumoMelhor.replaceChildren(criar("span", ["card__empresa"], "Nenhuma vaga no filtro atual."));
  }

  if (recomendacoes.length === 0) {
    resumoRecomendacao.replaceChildren(
      criar("li", [], "Você atende a todos os requisitos das vagas exibidas. Parabéns!"),
    );
  } else {
    resumoRecomendacao.replaceChildren(
      ...recomendacoes.map(({ habilidade, frequencia }) => {
        const li = criar("li");
        li.append(
          criar("span", ["tag", "tag--faltante"], habilidade),
          document.createTextNode(` pedida em ${frequencia} ${frequencia === 1 ? "vaga" : "vagas"}`),
        );
        return li;
      }),
    );
  }

  contadorAnalises.textContent = String(totalAnalises);
  resumo.hidden = false;
}

/** Oculta e esvazia o resumo. */
export function ocultarResumo() {
  resumo.hidden = true;
  resumoMelhor.replaceChildren();
  resumoRecomendacao.replaceChildren();
}

/** Leva o foco ao resumo (após uma análise iniciada pelo usuário). */
export function focarResumo() {
  tituloResumo.tabIndex = -1;
  tituloResumo.focus();
}

// ---------------------------------------------------------------------------
// Formulário
// ---------------------------------------------------------------------------

/**
 * Lê os valores brutos do formulário (validação fica em `dados.js`).
 * @returns {{nome: string, area: string, experienciaMeses: string, habilidades: string}}
 */
export function lerFormulario() {
  const dados = new FormData(elementos.form);
  const texto = (chave) => {
    const valor = dados.get(chave);
    return typeof valor === "string" ? valor : "";
  };
  return {
    nome: texto("nome"),
    area: texto("area"),
    experienciaMeses: texto("experienciaMeses"),
    habilidades: texto("habilidades"),
  };
}

/**
 * Preenche o formulário com o perfil salvo.
 * @param {import("./dados.js").Perfil} perfil
 */
export function preencherFormulario(perfil) {
  const { elements } = elementos.form;
  /** @type {HTMLInputElement} */ (elements.namedItem("nome")).value = perfil.nome;
  /** @type {HTMLSelectElement} */ (elements.namedItem("area")).value = perfil.area;
  /** @type {HTMLInputElement} */ (elements.namedItem("experienciaMeses")).value = String(perfil.experienciaMeses);
  /** @type {HTMLInputElement} */ (elements.namedItem("habilidades")).value = perfil.habilidades.join(", ");
}

/**
 * Exibe erros por campo (`aria-invalid` + mensagem ligada por
 * `aria-describedby`) e um resumo em `role="alert"`. Move o foco para o
 * primeiro campo inválido.
 *
 * @param {Record<string, string>} erros
 */
export function mostrarErrosFormulario(erros) {
  let primeiroInvalido = null;

  for (const campo of CAMPOS) {
    const controle = /** @type {HTMLElement} */ (elementos.form.elements.namedItem(campo));
    const mensagem = obter(`erro-${campo}`);
    const erro = erros[campo];

    controle.setAttribute("aria-invalid", String(Boolean(erro)));
    mensagem.textContent = erro ?? "";
    mensagem.hidden = !erro;
    if (erro && !primeiroInvalido) primeiroInvalido = controle;
  }

  const total = Object.keys(erros).length;
  formAlerta.textContent =
    total === 1 ? "Revise o campo destacado para continuar." : `Revise os ${total} campos destacados para continuar.`;
  formAlerta.hidden = false;
  primeiroInvalido?.focus();
}

/** Remove todas as marcações de erro do formulário. */
export function limparErrosFormulario() {
  for (const campo of CAMPOS) {
    const controle = /** @type {HTMLElement} */ (elementos.form.elements.namedItem(campo));
    const mensagem = obter(`erro-${campo}`);
    controle.removeAttribute("aria-invalid");
    mensagem.textContent = "";
    mensagem.hidden = true;
  }
  formAlerta.textContent = "";
  formAlerta.hidden = true;
}

/** Reinicia o formulário e foca o primeiro campo. */
export function limparFormulario() {
  elementos.form.reset();
  limparErrosFormulario();
  /** @type {HTMLElement} */ (elementos.form.elements.namedItem("nome")).focus();
}

// ---------------------------------------------------------------------------
// Abas
// ---------------------------------------------------------------------------

/**
 * Ativa uma aba (padrão WAI-ARIA Tabs): atualiza `aria-selected`, o
 * `tabindex` móvel (só a aba ativa entra na ordem do Tab) e o `hidden`
 * dos painéis. Nome desconhecido é ignorado.
 *
 * @param {"perfil" | "vagas"} abaAtiva
 * @param {{focar?: boolean}} [opcoes] `focar: true` move o foco para a aba
 *   (navegação por teclado).
 */
export function alternarAba(abaAtiva, { focar = false } = {}) {
  if (!ABAS.some(({ nome }) => nome === abaAtiva)) return;

  for (const { nome, aba, painel } of ABAS) {
    const ativa = nome === abaAtiva;
    aba.setAttribute("aria-selected", String(ativa));
    aba.tabIndex = ativa ? 0 : -1;
    painel.hidden = !ativa;
    if (ativa && focar) aba.focus();
  }
}

/** @returns {"perfil" | "vagas"} Nome da aba ativa. */
export function abaAtual() {
  return (ABAS.find(({ aba }) => aba.getAttribute("aria-selected") === "true") ?? ABAS[0]).nome;
}

// ---------------------------------------------------------------------------
// Filtros e tema
// ---------------------------------------------------------------------------

/**
 * Lê os valores atuais de filtro/ordenação.
 * @returns {{modalidade: string, ordenacao: string}}
 */
export function lerFiltros() {
  return { modalidade: elementos.filtroModalidade.value, ordenacao: elementos.ordenacao.value };
}

/** Volta o filtro de modalidade para "todas". */
export function resetarFiltroModalidade() {
  elementos.filtroModalidade.value = "todas";
}

/**
 * Aplica o tema na página.
 *
 * @param {"light" | "dark" | null} tema `null` = sem preferência salva:
 *   remove `data-theme` e o CSS segue `prefers-color-scheme`.
 * @param {boolean} escuroAtivo Estado visual efetivo (para `aria-pressed`).
 */
export function aplicarTema(tema, escuroAtivo) {
  const raiz = document.documentElement;
  if (tema) raiz.dataset.theme = tema;
  else delete raiz.dataset.theme;
  elementos.btnTema.setAttribute("aria-pressed", String(escuroAtivo));
}
