import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import {
  carregarVagas,
  validarVaga,
  validarPerfil,
  salvarPerfil,
  carregarPerfil,
  limparPerfil,
  salvarTema,
  carregarTema,
  CHAVE_PERFIL,
  CHAVE_TEMA,
  MENSAGEM_ERRO_VAGAS,
  URL_VAGAS,
} from "../assets/scripts/dados.js";
import { Vaga, VagaFrontEnd } from "../assets/scripts/motor.js";

// ---------------------------------------------------------------------------
// Dublês
// ---------------------------------------------------------------------------

/** Storage em memória compatível com a API usada por dados.js. */
function criarStorage(inicial = {}) {
  const mapa = new Map(Object.entries(inicial));
  return {
    getItem: (k) => (mapa.has(k) ? mapa.get(k) : null),
    setItem: (k, v) => void mapa.set(k, String(v)),
    removeItem: (k) => void mapa.delete(k),
    mapa,
  };
}

/** Storage que falha em todas as operações (modo privado/bloqueado). */
const storageBloqueado = {
  getItem() { throw new Error("SecurityError"); },
  setItem() { throw new Error("SecurityError"); },
  removeItem() { throw new Error("SecurityError"); },
};

/** Storage com cota excedida apenas na escrita. */
function storageSemCota() {
  const s = criarStorage();
  s.setItem = () => { throw new DOMException("cheio", "QuotaExceededError"); };
  return s;
}

const fetchJson = (corpo, status = 200) => {
  const chamadas = [];
  const fn = async (url) => {
    chamadas.push(url);
    return new Response(typeof corpo === "string" ? corpo : JSON.stringify(corpo), { status });
  };
  fn.chamadas = chamadas;
  return fn;
};

const vagaValida = (extra = {}) => ({
  id: "fe-jr-001",
  tipo: "frontend",
  titulo: "Front-end Júnior",
  empresa: "Empresa",
  modalidade: "remoto",
  localizacao: "Brasil",
  senioridade: "junior",
  salario: { min: 2000, max: 3000 },
  experienciaMinimaMeses: 6,
  stackPrincipal: "JavaScript",
  requisitos: ["JavaScript", "HTML"],
  ...extra,
});

const perfilValido = () => ({
  versao: 1,
  nome: "Ana",
  area: "front-end",
  experienciaMeses: 8,
  habilidades: ["html", "css", "javascript"],
});

// ---------------------------------------------------------------------------
// carregarVagas
// ---------------------------------------------------------------------------

describe("carregarVagas — sucesso", () => {
  it("instancia Vaga/VagaFrontEnd conforme tipo e usa a URL padrão", async () => {
    const fetchFn = fetchJson({
      versao: 1,
      vagas: [vagaValida(), vagaValida({ id: "geral-002", tipo: "geral", stackPrincipal: undefined })],
    });
    const r = await carregarVagas(undefined, fetchFn);

    assert.equal(r.estado, "sucesso");
    assert.equal(r.mensagem, null);
    assert.equal(r.descartadas, 0);
    assert.equal(r.vagas.length, 2);
    assert.ok(r.vagas[0] instanceof VagaFrontEnd);
    assert.ok(r.vagas[1] instanceof Vaga && !(r.vagas[1] instanceof VagaFrontEnd));
    assert.deepEqual(fetchFn.chamadas, [URL_VAGAS]);
  });

  it("o catálogo real assets/data/vagas.json passa na validação integralmente", async () => {
    const texto = await readFile(new URL("../assets/data/vagas.json", import.meta.url), "utf8");
    const r = await carregarVagas(URL_VAGAS, fetchJson(texto));
    assert.equal(r.estado, "sucesso");
    assert.equal(r.vagas.length, 6);
    assert.equal(r.descartadas, 0);
  });

  it("descarta itens inválidos e ids duplicados sem derrubar a carga", async () => {
    const r = await carregarVagas(URL_VAGAS, fetchJson({
      versao: 1,
      vagas: [vagaValida(), vagaValida(), { id: "x" }, null, "texto"],
    }));
    assert.equal(r.estado, "sucesso");
    assert.equal(r.vagas.length, 1);
    assert.equal(r.descartadas, 4);
  });
});

describe("carregarVagas — vazio", () => {
  it("lista vazia sinaliza estado vazio sem erro", async () => {
    const r = await carregarVagas(URL_VAGAS, fetchJson({ versao: 1, vagas: [] }));
    assert.equal(r.estado, "vazio");
    assert.deepEqual(r.vagas, []);
    assert.equal(typeof r.mensagem, "string");
  });

  it("lista só com itens inválidos também é vazio", async () => {
    const r = await carregarVagas(URL_VAGAS, fetchJson({ versao: 1, vagas: [{ id: "INVALIDO" }] }));
    assert.equal(r.estado, "vazio");
    assert.equal(r.descartadas, 1);
  });
});

describe("carregarVagas — erro", () => {
  const assertErro = (r) => {
    assert.equal(r.estado, "erro");
    assert.deepEqual(r.vagas, []);
    assert.equal(r.mensagem, MENSAGEM_ERRO_VAGAS);
  };

  for (const status of [404, 500]) {
    it(`HTTP ${status} (response.ok = false)`, async () => {
      assertErro(await carregarVagas(URL_VAGAS, fetchJson({ versao: 1, vagas: [] }, status)));
    });
  }

  it("falha de rede (Promise.reject)", async () => {
    assertErro(await carregarVagas(URL_VAGAS, () => Promise.reject(new TypeError("Failed to fetch"))));
  });

  it("fetch que lança de forma síncrona ou fetch ausente", async () => {
    assertErro(await carregarVagas(URL_VAGAS, () => { throw new Error("boom"); }));
    assertErro(await carregarVagas(URL_VAGAS, null));
  });

  it("JSON malformado", async () => {
    assertErro(await carregarVagas(URL_VAGAS, fetchJson("{ vagas: [")));
  });

  it("raiz fora do contrato", async () => {
    const raizes = [[], null, "x", { vagas: [] }, { versao: 2, vagas: [] }, { versao: 1, vagas: {} }];
    for (const raiz of raizes) {
      assertErro(await carregarVagas(URL_VAGAS, fetchJson(raiz)));
    }
  });

  it("excesso de itens (> 200)", async () => {
    const vagas = Array.from({ length: 201 }, (_, i) => vagaValida({ id: `v-${i}` }));
    assertErro(await carregarVagas(URL_VAGAS, fetchJson({ versao: 1, vagas })));
  });

  it("mensagem não expõe detalhes técnicos", async () => {
    const r = await carregarVagas(URL_VAGAS, () => Promise.reject(new Error("ECONNREFUSED 10.0.0.1 stack at x.js:1")));
    assert.doesNotMatch(r.mensagem, /ECONNREFUSED|stack|\.js|10\.0\.0\.1|Error/);
  });
});

describe("validarVaga — contrato 8.1", () => {
  it("aceita item válido e salário null", () => {
    assert.ok(validarVaga(vagaValida()));
    assert.ok(validarVaga(vagaValida({ salario: null })));
  });

  it("rejeita violações de contrato", () => {
    const invalidos = [
      { id: "Com Espaco" },
      { id: "a".repeat(41) },
      { tipo: "backend" },
      { modalidade: "Remoto" },
      { senioridade: "pleno" },
      { titulo: "" },
      { empresa: "x".repeat(101) },
      { salario: { min: 3000, max: 2000 } },
      { salario: { min: -1, max: 10 } },
      { salario: "3000" },
      { experienciaMinimaMeses: -1 },
      { experienciaMinimaMeses: 1.5 },
      { requisitos: [] },
      { requisitos: ["  ", ""] },
      { requisitos: ["html", 42] },
      { requisitos: Array.from({ length: 31 }, (_, i) => `r${i}`) },
      { stackPrincipal: "react" },
      { stackPrincipal: undefined },
    ];
    for (const extra of invalidos) {
      assert.equal(validarVaga(vagaValida(extra)), false, JSON.stringify(extra));
    }
    assert.equal(validarVaga(null), false);
    assert.equal(validarVaga([]), false);
  });

  it("vaga geral não exige stackPrincipal", () => {
    assert.ok(validarVaga(vagaValida({ tipo: "geral", stackPrincipal: undefined })));
  });
});

// ---------------------------------------------------------------------------
// Perfil
// ---------------------------------------------------------------------------

describe("validarPerfil — RN08", () => {
  it("aceita dados do formulário (string) e normaliza", () => {
    const r = validarPerfil({ nome: "  Ana ", area: "front-end", experienciaMeses: "8", habilidades: " HTML, css ,,Html" });
    assert.equal(r.valido, true);
    assert.deepEqual(r.perfil, { versao: 1, nome: "Ana", area: "front-end", experienciaMeses: 8, habilidades: ["html", "css"] });
  });

  it("aponta erro por campo nos limites", () => {
    const r = validarPerfil({ nome: "A", area: "gestao", experienciaMeses: 601, habilidades: [] });
    assert.equal(r.valido, false);
    assert.equal(r.perfil, null);
    assert.deepEqual(Object.keys(r.erros).sort(), ["area", "experienciaMeses", "habilidades", "nome"]);
  });

  it("aceita limites válidos", () => {
    const ok = (extra) => validarPerfil({ ...perfilValido(), ...extra }).valido;
    assert.ok(ok({ nome: "Al", experienciaMeses: 0 }));
    assert.ok(ok({ nome: "x".repeat(60), experienciaMeses: 600 }));
    assert.ok(ok({ habilidades: Array.from({ length: 30 }, (_, i) => `h${i}`) }));
    assert.equal(ok({ habilidades: Array.from({ length: 31 }, (_, i) => `h${i}`) }), false);
    assert.equal(ok({ habilidades: ["x".repeat(41)] }), false);
    assert.equal(ok({ experienciaMeses: "-1" }), false);
    assert.equal(ok({ experienciaMeses: "1e2" }), false);
  });

  it("entrada ausente não lança exceção", () => {
    assert.equal(validarPerfil(undefined).valido, false);
    assert.equal(validarPerfil("texto").valido, false);
  });
});

describe("Perfil no localStorage", () => {
  it("primeira visita devolve null", () => {
    assert.equal(carregarPerfil(criarStorage()), null);
  });

  it("JSON corrompido devolve null e remove a chave", () => {
    const s = criarStorage({ [CHAVE_PERFIL]: "{corrompido" });
    assert.equal(carregarPerfil(s), null);
    assert.equal(s.mapa.has(CHAVE_PERFIL), false);
  });

  it("dados válidos em JSON mas fora do contrato devolvem null", () => {
    const casos = ["null", "42", "[]", JSON.stringify({ ...perfilValido(), versao: 2 }), JSON.stringify({ ...perfilValido(), nome: "" })];
    for (const bruto of casos) {
      const s = criarStorage({ [CHAVE_PERFIL]: bruto });
      assert.equal(carregarPerfil(s), null, bruto);
      assert.equal(s.mapa.has(CHAVE_PERFIL), false, bruto);
    }
  });

  it("salvar + carregar persiste exatamente o perfil esperado", () => {
    const s = criarStorage();
    assert.equal(salvarPerfil(perfilValido(), s), true);
    assert.deepEqual(carregarPerfil(s), perfilValido());
  });

  it("LGPD: campos sensíveis não são gravados", () => {
    const s = criarStorage();
    const entrada = { ...perfilValido(), token: "abc", senha: "123", email: "a@b.c", cpf: "000", __proto__: { admin: true } };
    assert.equal(salvarPerfil(entrada, s), true);

    const gravado = JSON.parse(s.mapa.get(CHAVE_PERFIL));
    assert.deepEqual(Object.keys(gravado).sort(), ["area", "experienciaMeses", "habilidades", "nome", "versao"]);
    assert.doesNotMatch(s.mapa.get(CHAVE_PERFIL), /token|senha|email|cpf|abc|a@b\.c/);
  });

  it("LGPD: campos extras injetados no storage são descartados na leitura", () => {
    const s = criarStorage({ [CHAVE_PERFIL]: JSON.stringify({ ...perfilValido(), token: "abc", senha: "x" }) });
    assert.deepEqual(carregarPerfil(s), perfilValido());
  });

  it("não salva perfil inválido", () => {
    const s = criarStorage();
    assert.equal(salvarPerfil({ nome: "A" }, s), false);
    assert.equal(s.mapa.size, 0);
  });

  it("limparPerfil remove apenas a chave do perfil", () => {
    const s = criarStorage({ [CHAVE_PERFIL]: "x", [CHAVE_TEMA]: "dark" });
    assert.equal(limparPerfil(s), true);
    assert.deepEqual([...s.mapa.keys()], [CHAVE_TEMA]);
  });

  it("storage indisponível ou sem cota nunca lança", () => {
    assert.equal(carregarPerfil(storageBloqueado), null);
    assert.equal(salvarPerfil(perfilValido(), storageBloqueado), false);
    assert.equal(limparPerfil(storageBloqueado), false);
    assert.equal(salvarPerfil(perfilValido(), storageSemCota()), false);
    assert.equal(carregarPerfil(null), null);
    assert.equal(salvarPerfil(perfilValido(), null), false);
  });

  it("não altera o objeto de entrada", () => {
    const entrada = { ...perfilValido(), habilidades: [" HTML "] };
    const copia = structuredClone(entrada);
    salvarPerfil(entrada, criarStorage());
    assert.deepEqual(entrada, copia);
  });
});

// ---------------------------------------------------------------------------
// Tema
// ---------------------------------------------------------------------------

describe("Tema no localStorage", () => {
  for (const tema of ["light", "dark"]) {
    it(`persiste "${tema}"`, () => {
      const s = criarStorage();
      assert.equal(salvarTema(tema, s), true);
      assert.equal(carregarTema(s), tema);
    });
  }

  it("rejeita valores inválidos ao salvar", () => {
    const s = criarStorage();
    for (const tema of ["Dark", "claro", "", null, 1, "<script>"]) {
      assert.equal(salvarTema(tema, s), false);
    }
    assert.equal(s.mapa.size, 0);
  });

  it("fallback seguro: ausente ou adulterado devolve null e limpa o valor", () => {
    assert.equal(carregarTema(criarStorage()), null);
    const s = criarStorage({ [CHAVE_TEMA]: "neon" });
    assert.equal(carregarTema(s), null);
    assert.equal(s.mapa.has(CHAVE_TEMA), false);
  });

  it("storage indisponível ou sem cota nunca lança", () => {
    assert.equal(carregarTema(storageBloqueado), null);
    assert.equal(salvarTema("dark", storageBloqueado), false);
    assert.equal(salvarTema("dark", storageSemCota()), false);
    assert.equal(carregarTema(null), null);
  });
});
