/**
 * Orquestrador do SkillMatch Web: liga eventos da UI ao motor e à camada
 * de dados. Não contém regra de cálculo (RN02–RN07 ficam em `motor.js`).
 *
 * @module main
 */

import { analisarVagas, recomendarEstudos, criarContadorAnalises } from "./motor.js";
import {
  carregarVagas,
  validarPerfil,
  salvarPerfil,
  carregarPerfil,
  limparPerfil,
  salvarTema,
  carregarTema,
} from "./dados.js";
import * as ui from "./ui.js";

/** Estado em memória da sessão (nunca persistido além do perfil/tema). */
const estado = {
  /** @type {"carregando" | "sucesso" | "vazio" | "erro"} */
  carga: "carregando",
  /** @type {import("./motor.js").Vaga[]} */
  vagas: [],
  /** @type {import("./dados.js").Perfil | null} */
  perfil: null,
  /** @type {import("./motor.js").Resultado[]} */
  resultados: [],
  /** Identifica a carga mais recente (descarta respostas antigas). */
  cargaAtual: 0,
};

const contador = criarContadorAnalises();
const consultaEscuro = globalThis.matchMedia?.("(prefers-color-scheme: dark)");

// ---------------------------------------------------------------------------
// Filtro e ordenação de exibição (RB02)
// ---------------------------------------------------------------------------

/**
 * Comparador por salário: maior `salario.max` primeiro; "A combinar"
 * (`null`) por último. Empates mantêm a ordem de compatibilidade (sort estável).
 *
 * @param {import("./motor.js").Resultado} a
 * @param {import("./motor.js").Resultado} b
 */
const porSalario = (a, b) => (b.vaga.salario?.max ?? -1) - (a.vaga.salario?.max ?? -1);

/**
 * Aplica o filtro de modalidade preservando a ordem de compatibilidade.
 * @param {import("./motor.js").Resultado[]} resultados
 * @param {string} modalidade
 */
const filtrarPorModalidade = (resultados, modalidade) =>
  modalidade === "todas" ? resultados : resultados.filter((r) => r.vaga.modalidade === modalidade);

// ---------------------------------------------------------------------------
// Renderização
// ---------------------------------------------------------------------------

/** Estado orientativo quando as vagas existem mas ainda não há perfil. */
function renderizarOrientacao() {
  const total = estado.vagas.length;
  ui.renderizarVazio({
    titulo: "Preencha seu perfil para ver a compatibilidade",
    texto: `${total} ${total === 1 ? "vaga disponível" : "vagas disponíveis"} para análise.`,
  });
}

/** Renderiza cards e resumo conforme filtros atuais, sem novo fetch. */
function renderizarResultados() {
  if (!estado.perfil || estado.carga !== "sucesso") return;

  const { modalidade, ordenacao } = ui.lerFiltros();
  const filtrados = filtrarPorModalidade(estado.resultados, modalidade);
  const melhor = filtrados[0] ?? null;

  ui.renderizarResumo({
    nome: estado.perfil.nome,
    melhor,
    recomendacoes: recomendarEstudos(filtrados),
    totalAnalises: contador.obter(),
  });

  if (filtrados.length === 0) {
    ui.renderizarVazio({
      titulo: "Nenhuma vaga encontrada para este filtro",
      texto: "Tente outra modalidade ou veja todas as vagas.",
      acao: {
        rotulo: "Mostrar todas",
        aoClicar: () => {
          ui.resetarFiltroModalidade();
          renderizarResultados();
        },
      },
    });
    return;
  }

  const exibidos = ordenacao === "salario" ? [...filtrados].sort(porSalario) : filtrados;
  ui.renderizarVagas(exibidos, melhor?.vaga.id ?? null);
}

/**
 * Executa uma análise com o perfil atual e incrementa o contador da sessão
 * (closure) via callback do motor.
 */
function executarAnalise() {
  if (!estado.perfil || estado.carga !== "sucesso") return;

  analisarVagas(estado.perfil, estado.vagas, (resultados) => {
    estado.resultados = resultados;
    contador.incrementar();
    renderizarResultados();
  });
}

// ---------------------------------------------------------------------------
// Carga de vagas
// ---------------------------------------------------------------------------

/** Busca as vagas tratando os estados carregando/vazio/erro/sucesso. */
async function iniciarCarga() {
  const id = ++estado.cargaAtual;
  estado.carga = "carregando";
  ui.renderizarCarregando();

  const { estado: resultado, vagas, mensagem } = await carregarVagas();
  if (id !== estado.cargaAtual) return;

  estado.carga = resultado;
  estado.vagas = vagas;

  if (resultado === "erro") {
    ui.ocultarResumo();
    ui.renderizarErro(mensagem ?? "", iniciarCarga);
    return;
  }
  if (resultado === "vazio") {
    ui.ocultarResumo();
    ui.renderizarVazio({ titulo: "Nenhuma vaga encontrada", texto: mensagem ?? undefined });
    return;
  }

  if (estado.perfil) executarAnalise();
  else renderizarOrientacao();
}

// ---------------------------------------------------------------------------
// Tema
// ---------------------------------------------------------------------------

/** @returns {boolean} Se o tema escuro está visualmente ativo. */
/**
 * Tema efetivo: o salvo (válido) ou, sem preferência, o do sistema. É a
 * mesma regra de `tema-inicial.js`, então na carga o valor não muda.
 * @returns {"light" | "dark"}
 */
function temaEfetivo() {
  return carregarTema() ?? (consultaEscuro?.matches ? "dark" : "light");
}

function iniciarTema() {
  const tema = temaEfetivo();
  ui.aplicarTema(tema, tema === "dark");

  // Sem preferência salva, acompanha mudanças do sistema.
  consultaEscuro?.addEventListener?.("change", () => {
    if (carregarTema()) return;
    const tema = temaEfetivo();
    ui.aplicarTema(tema, tema === "dark");
  });
}

function alternarTema() {
  const novo = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  salvarTema(novo);
  ui.aplicarTema(novo, novo === "dark");
}

// ---------------------------------------------------------------------------
// Eventos
// ---------------------------------------------------------------------------

/** @param {SubmitEvent} evento */
function aoEnviarPerfil(evento) {
  evento.preventDefault();

  const { valido, erros, perfil } = validarPerfil(ui.lerFormulario());
  if (!valido || !perfil) {
    ui.mostrarErrosFormulario(erros);
    return;
  }

  ui.limparErrosFormulario();
  estado.perfil = perfil;
  salvarPerfil(perfil); // falha de storage não impede a análise

  // Exibe a aba Vagas mesmo se a carga ainda estiver em andamento ou com
  // erro: o usuário vê o estado correspondente (carregando/erro).
  const pronto = estado.carga === "sucesso";
  ui.alternarAba("vagas", { focar: !pronto });
  if (pronto) {
    executarAnalise();
    ui.focarResumo();
  }
}

function aoLimparPerfil() {
  limparPerfil();
  estado.perfil = null;
  estado.resultados = [];
  ui.alternarAba("perfil"); // antes de limpar: o foco vai para o campo nome
  ui.limparFormulario();
  ui.ocultarResumo();
  if (estado.carga === "sucesso") renderizarOrientacao();
}

/** @param {MouseEvent} evento */
function aoClicarAba(evento) {
  const alvo = /** @type {HTMLElement} */ (evento.target).closest('[role="tab"]');
  const item = ui.ABAS.find(({ aba }) => aba === alvo);
  if (item) ui.alternarAba(item.nome);
}

/**
 * Teclado no tablist (ativação automática): setas esquerda/direita circulam
 * entre as abas; Home/End vão para a primeira/última.
 * @param {KeyboardEvent} evento
 */
function aoTeclarAbas(evento) {
  const total = ui.ABAS.length;
  const atual = ui.ABAS.findIndex(({ nome }) => nome === ui.abaAtual());
  const destinos = {
    ArrowRight: (atual + 1) % total,
    ArrowLeft: (atual - 1 + total) % total,
    Home: 0,
    End: total - 1,
  };
  if (!(evento.key in destinos)) return;

  evento.preventDefault();
  ui.alternarAba(ui.ABAS[destinos[evento.key]].nome, { focar: true });
}

function registrarEventos() {
  ui.elementos.form.addEventListener("submit", aoEnviarPerfil);
  ui.elementos.btnLimpar.addEventListener("click", aoLimparPerfil);
  ui.elementos.btnTema.addEventListener("click", alternarTema);
  ui.elementos.filtroModalidade.addEventListener("change", renderizarResultados);
  ui.elementos.ordenacao.addEventListener("change", renderizarResultados);
  ui.elementos.listaAbas.addEventListener("click", aoClicarAba);
  ui.elementos.listaAbas.addEventListener("keydown", aoTeclarAbas);
}

// ---------------------------------------------------------------------------
// Inicialização (módulos são adiados: o DOM já está pronto aqui)
// ---------------------------------------------------------------------------

function iniciar() {
  iniciarTema();
  registrarEventos();

  // Primeira visita: aba Perfil. Com perfil salvo, a análise roda sozinha e
  // a aba Vagas é exibida.
  estado.perfil = carregarPerfil();
  if (estado.perfil) ui.preencherFormulario(estado.perfil);
  ui.alternarAba(estado.perfil ? "vagas" : "perfil");

  iniciarCarga();
}

iniciar();
