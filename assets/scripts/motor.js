/**
 * Motor de compatibilidade do SkillMatch Web.
 *
 * Módulo puro: não acessa DOM, rede nem armazenamento. Nenhuma função
 * deste arquivo altera os objetos recebidos (candidato, vagas, resultados).
 * Regras de negócio implementadas: RN01 a RN07 de `docs/arquitetura.md`.
 *
 * @module motor
 */

/** @typedef {"Alta" | "Média" | "Baixa"} Classificacao */

/**
 * @typedef {Object} Compatibilidade
 * @property {number} percentual Inteiro de 0 a 100.
 * @property {string[]} encontradas Requisitos da vaga que o candidato possui.
 * @property {string[]} faltantes Requisitos da vaga que o candidato não possui.
 * @property {Classificacao} classificacao Faixa conforme RN03.
 */

/**
 * @typedef {Compatibilidade & { vaga: Vaga }} Resultado
 */

/**
 * @typedef {Object} Candidato
 * @property {string} [nome]
 * @property {string} [area]
 * @property {number} [experienciaMeses]
 * @property {string[]} [habilidades]
 */

const MODALIDADES = new Set(["remoto", "hibrido", "presencial"]);
const SENIORIDADES = new Set(["junior", "estagio"]);
const PESO_STACK_PRINCIPAL = 2;
const PESO_PADRAO = 1;

/**
 * Normaliza uma lista de habilidades (RN01): `trim` + `toLowerCase`,
 * descarta itens vazios ou não-string e remove duplicatas preservando a
 * ordem da primeira ocorrência.
 *
 * @param {unknown} lista Valor bruto; qualquer coisa que não seja array vira `[]`.
 * @returns {string[]} Nova lista normalizada (a original não é alterada).
 */
export function normalizarHabilidades(lista) {
  if (!Array.isArray(lista)) return [];

  const vistas = new Set();
  const normalizadas = [];
  for (const item of lista) {
    if (typeof item !== "string") continue;
    const habilidade = item.trim().toLowerCase();
    if (habilidade === "" || vistas.has(habilidade)) continue;
    vistas.add(habilidade);
    normalizadas.push(habilidade);
  }
  return normalizadas;
}

/**
 * Classifica um percentual nas faixas da RN03.
 *
 * @param {number} percentual Inteiro de 0 a 100.
 * @returns {Classificacao}
 */
export function classificar(percentual) {
  if (percentual >= 80) return "Alta";
  if (percentual >= 50) return "Média";
  return "Baixa";
}

/**
 * Converte um valor em inteiro não negativo; retorna 0 quando inválido.
 * @param {unknown} valor
 * @returns {number}
 */
function inteiroNaoNegativo(valor) {
  return Number.isInteger(valor) && valor >= 0 ? valor : 0;
}

/**
 * Copia defensivamente a faixa salarial; `null` representa "A combinar".
 * @param {unknown} salario
 * @returns {{min: number, max: number} | null}
 */
function copiarSalario(salario) {
  if (salario === null || typeof salario !== "object") return null;
  const { min, max } = /** @type {{min: unknown, max: unknown}} */ (salario);
  if (!Number.isInteger(min) || !Number.isInteger(max) || min < 0 || min > max) return null;
  return Object.freeze({ min, max });
}

/**
 * Vaga genérica (classe base da RN05).
 *
 * A compatibilidade é a razão simples entre requisitos atendidos e total
 * de requisitos (RN02). A validação estrutural completa do JSON é
 * responsabilidade de `dados.js`; aqui os campos são apenas copiados e
 * saneados para que o cálculo nunca lance exceção.
 */
export class Vaga {
  /**
   * @param {Object} dados Objeto vindo do JSON (não é alterado).
   * @param {string} dados.id
   * @param {string} dados.titulo
   * @param {string} dados.empresa
   * @param {"remoto"|"hibrido"|"presencial"} dados.modalidade
   * @param {string} dados.localizacao
   * @param {"junior"|"estagio"} dados.senioridade
   * @param {{min: number, max: number} | null} dados.salario
   * @param {number} dados.experienciaMinimaMeses
   * @param {string[]} dados.requisitos
   */
  constructor({
    id,
    titulo,
    empresa,
    modalidade,
    localizacao,
    senioridade,
    salario,
    experienciaMinimaMeses,
    requisitos,
  } = {}) {
    this.id = String(id ?? "");
    this.titulo = String(titulo ?? "");
    this.empresa = String(empresa ?? "");
    this.modalidade = MODALIDADES.has(modalidade) ? modalidade : "presencial";
    this.localizacao = String(localizacao ?? "");
    this.senioridade = SENIORIDADES.has(senioridade) ? senioridade : "junior";
    this.salario = copiarSalario(salario);
    this.experienciaMinimaMeses = inteiroNaoNegativo(experienciaMinimaMeses);
    this.requisitos = Object.freeze(normalizarHabilidades(requisitos));
  }

  /**
   * Separa os requisitos da vaga em encontrados e faltantes.
   * @param {string[]} habilidadesNormalizadas
   * @returns {{encontradas: string[], faltantes: string[]}}
   */
  separarRequisitos(habilidadesNormalizadas) {
    const possui = new Set(habilidadesNormalizadas);
    return {
      encontradas: this.requisitos.filter((req) => possui.has(req)),
      faltantes: this.requisitos.filter((req) => !possui.has(req)),
    };
  }

  /**
   * Calcula a compatibilidade simples (RN02): atendidos / total × 100,
   * arredondado. Vaga sem requisitos resulta em 0%.
   *
   * @param {unknown} habilidades Habilidades do candidato (normalizadas aqui).
   * @returns {Compatibilidade}
   */
  calcularCompatibilidade(habilidades) {
    const { encontradas, faltantes } = this.separarRequisitos(normalizarHabilidades(habilidades));
    const total = this.requisitos.length;
    const percentual = total === 0 ? 0 : Math.round((encontradas.length / total) * 100);
    return { percentual, encontradas, faltantes, classificacao: classificar(percentual) };
  }
}

/**
 * Vaga de front-end com stack principal (RN05).
 *
 * Justificativa: em vagas de front-end, dominar a stack principal pesa
 * mais do que habilidades periféricas. Por isso o requisito igual a
 * `stackPrincipal` vale peso 2 e os demais peso 1. Se a stack não constar
 * nos requisitos (invariante garantida por `dados.js`), o cálculo se
 * comporta como o da classe base.
 */
export class VagaFrontEnd extends Vaga {
  /**
   * @param {ConstructorParameters<typeof Vaga>[0] & { stackPrincipal: string }} dados
   */
  constructor(dados = {}) {
    super(dados);
    this.stackPrincipal = normalizarHabilidades([dados.stackPrincipal])[0] ?? "";
  }

  /**
   * Peso de um requisito no cálculo ponderado.
   * @param {string} requisito
   * @returns {number}
   */
  pesoDe(requisito) {
    return requisito === this.stackPrincipal ? PESO_STACK_PRINCIPAL : PESO_PADRAO;
  }

  /**
   * Sobrescreve o cálculo base aplicando peso extra à stack principal:
   * soma dos pesos atendidos / soma dos pesos totais × 100, arredondado.
   *
   * @param {unknown} habilidades
   * @returns {Compatibilidade}
   */
  calcularCompatibilidade(habilidades) {
    const { encontradas, faltantes } = this.separarRequisitos(normalizarHabilidades(habilidades));
    const somarPesos = (lista) => lista.reduce((soma, req) => soma + this.pesoDe(req), 0);
    const total = somarPesos(this.requisitos);
    const percentual = total === 0 ? 0 : Math.round((somarPesos(encontradas) / total) * 100);
    return { percentual, encontradas, faltantes, classificacao: classificar(percentual) };
  }
}

/**
 * Factory: converte objetos brutos do JSON em instâncias de `Vaga` ou
 * `VagaFrontEnd` conforme `tipo`. Itens que não são objetos são ignorados.
 *
 * @param {unknown} itens Array vindo do JSON já validado por `dados.js`.
 * @returns {Vaga[]}
 */
export function criarVagas(itens) {
  if (!Array.isArray(itens)) return [];
  return itens
    .filter((item) => item !== null && typeof item === "object")
    .map((item) => (item.tipo === "frontend" ? new VagaFrontEnd(item) : new Vaga(item)));
}

/**
 * Localiza uma vaga pelo `id`.
 *
 * @param {Vaga[]} vagas
 * @param {string} id
 * @returns {Vaga | null}
 */
export function buscarVagaPorId(vagas, id) {
  if (!Array.isArray(vagas)) return null;
  return vagas.find((vaga) => vaga.id === id) ?? null;
}

/**
 * Cria o comparador de resultados da RN04 (closure sobre a experiência).
 * Ordem: percentual desc → atende experiência mínima → menor distância
 * entre experiência do candidato e mínima da vaga → ordem original
 * (garantida pela estabilidade de `Array.prototype.sort`).
 *
 * @param {number} experienciaMeses Experiência do candidato.
 * @returns {(a: Resultado, b: Resultado) => number}
 */
export function criarComparador(experienciaMeses) {
  const exp = inteiroNaoNegativo(experienciaMeses);
  return (a, b) => {
    if (a.percentual !== b.percentual) return b.percentual - a.percentual;

    const aAtende = exp >= a.vaga.experienciaMinimaMeses;
    const bAtende = exp >= b.vaga.experienciaMinimaMeses;
    if (aAtende !== bAtende) return aAtende ? -1 : 1;

    const distanciaA = Math.abs(exp - a.vaga.experienciaMinimaMeses);
    const distanciaB = Math.abs(exp - b.vaga.experienciaMinimaMeses);
    return distanciaA - distanciaB;
  };
}

/**
 * Analisa todas as vagas para o candidato: calcula, classifica e ordena
 * (RN02–RN05). Entradas inválidas resultam em lista vazia, nunca em exceção.
 *
 * @param {Candidato} candidato Não é alterado.
 * @param {Vaga[]} vagas Não é alterado; itens que não são `Vaga` são ignorados.
 * @param {(resultados: Resultado[]) => void} [aoConcluir] Callback opcional
 *   chamado com os resultados ordenados.
 * @returns {Resultado[]} Nova lista ordenada.
 */
export function analisarVagas(candidato, vagas, aoConcluir) {
  const habilidades = normalizarHabilidades(candidato?.habilidades);
  const lista = Array.isArray(vagas) ? vagas : [];

  const resultados = lista
    .filter((vaga) => vaga instanceof Vaga)
    .map((vaga) => ({ vaga, ...vaga.calcularCompatibilidade(habilidades) }))
    .sort(criarComparador(candidato?.experienciaMeses));

  if (typeof aoConcluir === "function") aoConcluir(resultados);
  return resultados;
}

/**
 * Retorna a melhor vaga para o candidato, aplicando o desempate por
 * experiência (RN04).
 *
 * @param {Candidato} candidato
 * @param {Vaga[]} vagas
 * @returns {Resultado | null} `null` quando não há vagas.
 */
export function encontrarMelhorVaga(candidato, vagas) {
  return analisarVagas(candidato, vagas)[0] ?? null;
}

/**
 * Gera a recomendação de estudo (RN07): habilidades faltantes mais
 * frequentes entre os resultados, por frequência desc e, no empate,
 * ordem alfabética (pt-BR).
 *
 * @param {Resultado[]} resultados
 * @param {number} [limite=3]
 * @returns {{habilidade: string, frequencia: number}[]} Vazio se nada faltar.
 */
export function recomendarEstudos(resultados, limite = 3) {
  if (!Array.isArray(resultados)) return [];

  const frequencias = resultados
    .flatMap((resultado) => (Array.isArray(resultado?.faltantes) ? resultado.faltantes : []))
    .reduce((mapa, habilidade) => mapa.set(habilidade, (mapa.get(habilidade) ?? 0) + 1), new Map());

  return [...frequencias]
    .map(([habilidade, frequencia]) => ({ habilidade, frequencia }))
    .sort((a, b) => b.frequencia - a.frequencia || a.habilidade.localeCompare(b.habilidade, "pt-BR"))
    .slice(0, Math.max(0, limite));
}

/**
 * Cria um contador de análises da sessão (RN06). O estado fica preso na
 * closure: não é persistido e cada contador é independente.
 *
 * @returns {{incrementar: () => number, obter: () => number}}
 */
export function criarContadorAnalises() {
  let total = 0;
  return {
    incrementar: () => ++total,
    obter: () => total,
  };
}
