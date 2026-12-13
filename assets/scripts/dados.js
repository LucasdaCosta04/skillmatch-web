/**
 * Camada de dados do SkillMatch Web: carga das vagas via `fetch` e
 * persistência local (perfil e tema) em `localStorage`.
 *
 * Decisões de segurança/LGPD (docs/arquitetura.md, seção 9):
 * - Nenhuma função lança exceção para o chamador: falhas viram retornos
 *   estruturados (`estado: "erro"`, `null` ou `false`).
 * - Mensagens destinadas ao usuário são genéricas (sem stack trace, URL ou
 *   detalhe técnico).
 * - O perfil é gravado e lido por lista branca de campos; qualquer campo
 *   extra (token, senha, e-mail, CPF...) é descartado.
 * - `fetch` e `storage` são injetáveis para testes em Node.js.
 *
 * @module dados
 */

import { criarVagas, normalizarHabilidades } from "./motor.js";

export const URL_VAGAS = "./assets/data/vagas.json";
export const CHAVE_PERFIL = "skillmatch:perfil";
export const CHAVE_TEMA = "skillmatch:tema";

export const MENSAGEM_ERRO_VAGAS =
  "Não foi possível carregar as vagas. Verifique sua conexão e tente novamente.";
export const MENSAGEM_VAZIO_VAGAS = "Nenhuma vaga disponível no momento.";

const VERSAO_DADOS = 1;
const MAX_VAGAS = 200;
const MAX_REQUISITOS = 30;
const TIPOS = new Set(["frontend", "geral"]);
const MODALIDADES = new Set(["remoto", "hibrido", "presencial"]);
const SENIORIDADES = new Set(["junior", "estagio"]);
const AREAS = new Set(["front-end", "back-end", "full-stack", "outra"]);
const TEMAS = new Set(["light", "dark"]);
const PADRAO_ID = /^[a-z0-9-]{1,40}$/;

/**
 * @typedef {Object} ResultadoCarga
 * @property {"sucesso" | "vazio" | "erro"} estado
 * @property {import("./motor.js").Vaga[]} vagas Sempre um array (vazio em "vazio"/"erro").
 * @property {string | null} mensagem Texto amigável para a UI; `null` em "sucesso".
 * @property {number} descartadas Itens do JSON rejeitados pela validação.
 */

/**
 * @typedef {Object} Perfil
 * @property {1} versao
 * @property {string} nome
 * @property {"front-end" | "back-end" | "full-stack" | "outra"} area
 * @property {number} experienciaMeses
 * @property {string[]} habilidades
 */

// ---------------------------------------------------------------------------
// Utilitários de validação
// ---------------------------------------------------------------------------

/** @param {unknown} v @returns {v is Record<string, unknown>} */
const ehObjeto = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** @param {unknown} v @param {number} min @param {number} max */
const ehTexto = (v, min, max) =>
  typeof v === "string" && v.trim().length >= min && v.trim().length <= max;

/** @param {unknown} v @param {number} min @param {number} max */
const ehInteiroEntre = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

/**
 * Valida um item de vaga contra o contrato da seção 8.1.
 *
 * @param {unknown} item
 * @returns {boolean}
 */
export function validarVaga(item) {
  if (!ehObjeto(item)) return false;

  const { id, tipo, titulo, empresa, localizacao, modalidade, senioridade, salario } = item;
  if (typeof id !== "string" || !PADRAO_ID.test(id)) return false;
  if (!TIPOS.has(tipo) || !MODALIDADES.has(modalidade) || !SENIORIDADES.has(senioridade)) return false;
  if (!ehTexto(titulo, 1, 100) || !ehTexto(empresa, 1, 100) || !ehTexto(localizacao, 1, 100)) return false;
  if (!ehInteiroEntre(item.experienciaMinimaMeses, 0, 600)) return false;

  if (salario !== null) {
    if (!ehObjeto(salario)) return false;
    if (!Number.isInteger(salario.min) || !Number.isInteger(salario.max)) return false;
    if (salario.min < 0 || salario.min > salario.max) return false;
  }

  const { requisitos } = item;
  if (!Array.isArray(requisitos) || requisitos.length > MAX_REQUISITOS) return false;
  if (!requisitos.every((r) => typeof r === "string")) return false;
  const normalizados = normalizarHabilidades(requisitos);
  if (normalizados.length === 0) return false;

  if (tipo === "frontend") {
    const [stack] = normalizarHabilidades([item.stackPrincipal]);
    if (!stack || !normalizados.includes(stack)) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Carga das vagas
// ---------------------------------------------------------------------------

/**
 * Carrega, valida e instancia as vagas.
 *
 * Fluxo: `fetch` → `response.ok` → `response.json()` → validação da raiz
 * (`{ versao: 1, vagas: [] }`) → validação item a item (inválidos e ids
 * duplicados são descartados) → `criarVagas`.
 *
 * Erro de rede, HTTP não-ok, JSON malformado ou raiz fora do contrato
 * resultam em `estado: "erro"`. Lista vazia (ou só com itens inválidos)
 * resulta em `estado: "vazio"`.
 *
 * @param {string} [url]
 * @param {typeof fetch} [fetchFn]
 * @returns {Promise<ResultadoCarga>} Nunca rejeita.
 */
export async function carregarVagas(url = URL_VAGAS, fetchFn = globalThis.fetch) {
  const erro = { estado: "erro", vagas: [], mensagem: MENSAGEM_ERRO_VAGAS, descartadas: 0 };

  let dados;
  try {
    if (typeof fetchFn !== "function") return erro;
    const response = await fetchFn(url);
    if (!response || !response.ok) return erro;
    dados = await response.json();
  } catch {
    return erro;
  }

  if (!ehObjeto(dados) || dados.versao !== VERSAO_DADOS || !Array.isArray(dados.vagas)) return erro;
  if (dados.vagas.length > MAX_VAGAS) return erro;

  const idsVistos = new Set();
  const validas = dados.vagas.filter((item) => {
    if (!validarVaga(item) || idsVistos.has(item.id)) return false;
    idsVistos.add(item.id);
    return true;
  });
  const descartadas = dados.vagas.length - validas.length;

  if (validas.length === 0) {
    return { estado: "vazio", vagas: [], mensagem: MENSAGEM_VAZIO_VAGAS, descartadas };
  }
  return { estado: "sucesso", vagas: criarVagas(validas), mensagem: null, descartadas };
}

// ---------------------------------------------------------------------------
// Perfil
// ---------------------------------------------------------------------------

/**
 * Valida e higieniza um perfil (RN08). Aceita tanto dados do formulário
 * (experiência como string numérica, habilidades separadas por vírgula)
 * quanto o objeto já persistido.
 *
 * @param {unknown} entrada
 * @returns {{valido: boolean, erros: Record<string, string>, perfil: Perfil | null}}
 *   `perfil` contém apenas os campos da lista branca.
 */
export function validarPerfil(entrada) {
  const dados = ehObjeto(entrada) ? entrada : {};
  /** @type {Record<string, string>} */
  const erros = {};

  const nome = typeof dados.nome === "string" ? dados.nome.trim() : "";
  if (nome.length < 2 || nome.length > 60) erros.nome = "Informe um nome ou apelido com 2 a 60 caracteres.";

  const area = dados.area;
  if (!AREAS.has(area)) erros.area = "Selecione uma área de atuação.";

  const expBruta = dados.experienciaMeses;
  const experienciaMeses =
    typeof expBruta === "string" && /^\d{1,3}$/.test(expBruta.trim()) ? Number(expBruta.trim()) : expBruta;
  if (!ehInteiroEntre(experienciaMeses, 0, 600)) {
    erros.experienciaMeses = "Informe a experiência em meses (número inteiro de 0 a 600).";
  }

  const listaBruta =
    typeof dados.habilidades === "string" ? dados.habilidades.split(",") : dados.habilidades;
  const habilidades = normalizarHabilidades(listaBruta);
  if (habilidades.length === 0 || habilidades.length > 30) {
    erros.habilidades = "Informe de 1 a 30 habilidades separadas por vírgula.";
  } else if (habilidades.some((h) => h.length > 40)) {
    erros.habilidades = "Cada habilidade deve ter no máximo 40 caracteres.";
  }

  const valido = Object.keys(erros).length === 0;
  return {
    valido,
    erros,
    perfil: valido
      ? { versao: VERSAO_DADOS, nome, area: /** @type {Perfil["area"]} */ (area), experienciaMeses, habilidades }
      : null,
  };
}

/**
 * Obtém o `localStorage` do ambiente de forma segura (alguns navegadores
 * lançam `SecurityError` ao simplesmente acessar a propriedade).
 *
 * @returns {Storage | null}
 */
function storagePadrao() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * Remove uma chave sem propagar erro.
 * @param {Storage | null | undefined} storage
 * @param {string} chave
 * @returns {boolean}
 */
function removerChave(storage, chave) {
  try {
    storage?.removeItem(chave);
    return Boolean(storage);
  } catch {
    return false;
  }
}

/**
 * Salva o perfil após validação, gravando somente os campos permitidos.
 *
 * @param {unknown} perfil
 * @param {Storage | null} [storage]
 * @returns {boolean} `false` se o perfil for inválido ou o storage falhar.
 */
export function salvarPerfil(perfil, storage = storagePadrao()) {
  const { valido, perfil: limpo } = validarPerfil(perfil);
  if (!valido || !storage) return false;
  try {
    storage.setItem(CHAVE_PERFIL, JSON.stringify(limpo));
    return true;
  } catch {
    return false;
  }
}

/**
 * Lê o perfil salvo.
 *
 * - Primeira visita (chave ausente) → `null`.
 * - JSON corrompido, versão diferente ou dados fora da RN08 → a chave é
 *   removida e retorna `null`.
 * - Campos extras eventualmente presentes são descartados.
 *
 * @param {Storage | null} [storage]
 * @returns {Perfil | null}
 */
export function carregarPerfil(storage = storagePadrao()) {
  if (!storage) return null;

  let bruto;
  try {
    bruto = storage.getItem(CHAVE_PERFIL);
  } catch {
    return null;
  }
  if (bruto === null || bruto === undefined) return null;

  try {
    const obj = JSON.parse(bruto);
    if (!ehObjeto(obj) || obj.versao !== VERSAO_DADOS) throw new TypeError("perfil fora do contrato");
    const { valido, perfil } = validarPerfil(obj);
    if (!valido) throw new TypeError("perfil inválido");
    return perfil;
  } catch {
    removerChave(storage, CHAVE_PERFIL);
    return null;
  }
}

/**
 * Apaga o perfil salvo (direito de eliminação — LGPD art. 18, VI).
 *
 * @param {Storage | null} [storage]
 * @returns {boolean} `false` se o storage estiver indisponível.
 */
export function limparPerfil(storage = storagePadrao()) {
  return removerChave(storage, CHAVE_PERFIL);
}

// ---------------------------------------------------------------------------
// Tema
// ---------------------------------------------------------------------------

/**
 * Salva a preferência de tema. Aceita apenas `"light"` ou `"dark"`.
 *
 * @param {unknown} tema
 * @param {Storage | null} [storage]
 * @returns {boolean}
 */
export function salvarTema(tema, storage = storagePadrao()) {
  if (!TEMAS.has(tema) || !storage) return false;
  try {
    storage.setItem(CHAVE_TEMA, /** @type {string} */ (tema));
    return true;
  } catch {
    return false;
  }
}

/**
 * Lê a preferência de tema.
 *
 * Retorna `null` quando não há preferência válida (primeira visita, valor
 * adulterado ou storage indisponível); nesse caso a UI segue
 * `prefers-color-scheme` (RB01). Valores inválidos são removidos.
 *
 * @param {Storage | null} [storage]
 * @returns {"light" | "dark" | null}
 */
export function carregarTema(storage = storagePadrao()) {
  if (!storage) return null;
  let valor;
  try {
    valor = storage.getItem(CHAVE_TEMA);
  } catch {
    return null;
  }
  if (TEMAS.has(valor)) return /** @type {"light" | "dark"} */ (valor);
  if (valor !== null && valor !== undefined) removerChave(storage, CHAVE_TEMA);
  return null;
}
