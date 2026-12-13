import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import {
  normalizarHabilidades,
  classificar,
  Vaga,
  VagaFrontEnd,
  criarVagas,
  buscarVagaPorId,
  analisarVagas,
  encontrarMelhorVaga,
  recomendarEstudos,
  criarContadorAnalises,
} from "../assets/scripts/motor.js";

const base = {
  titulo: "Vaga",
  empresa: "Empresa",
  modalidade: "remoto",
  localizacao: "Brasil",
  senioridade: "junior",
  salario: { min: 2000, max: 3000 },
  experienciaMinimaMeses: 0,
};

const vaga = (extra) => new Vaga({ ...base, ...extra });
const vagaFE = (extra) => new VagaFrontEnd({ ...base, ...extra });

describe("normalizarHabilidades (RN01)", () => {
  it("aplica trim, lowercase, remove vazios e duplicatas preservando ordem", () => {
    assert.deepEqual(
      normalizarHabilidades(["  JavaScript ", "html", "HTML ", "", "   ", "Css"]),
      ["javascript", "html", "css"],
    );
  });

  it("ignora itens não-string e entradas que não são array", () => {
    assert.deepEqual(normalizarHabilidades(["git", null, 42, undefined, {}, "Git"]), ["git"]);
    assert.deepEqual(normalizarHabilidades(undefined), []);
    assert.deepEqual(normalizarHabilidades("javascript"), []);
  });

  it("não altera o array original", () => {
    const original = [" HTML ", "html"];
    normalizarHabilidades(original);
    assert.deepEqual(original, [" HTML ", "html"]);
  });
});

describe("classificar (RN03)", () => {
  it("respeita os limites das faixas", () => {
    const casos = [[0, "Baixa"], [49, "Baixa"], [50, "Média"], [79, "Média"], [80, "Alta"], [100, "Alta"]];
    for (const [percentual, esperado] of casos) {
      assert.equal(classificar(percentual), esperado, `percentual ${percentual}`);
    }
  });
});

describe("Vaga.calcularCompatibilidade (RN02)", () => {
  const v = vaga({ id: "v1", requisitos: ["JavaScript", "HTML", "CSS", "Git", "React"] });

  it("calcula percentual, encontradas, faltantes e classificação Alta", () => {
    assert.deepEqual(v.calcularCompatibilidade(["javascript", "html", "css", "git"]), {
      percentual: 80,
      encontradas: ["javascript", "html", "css", "git"],
      faltantes: ["react"],
      classificacao: "Alta",
    });
  });

  it("classifica Média", () => {
    const r = v.calcularCompatibilidade(["javascript", "html", "css"]);
    assert.equal(r.percentual, 60);
    assert.equal(r.classificacao, "Média");
  });

  it("classifica Baixa", () => {
    const r = v.calcularCompatibilidade(["git"]);
    assert.equal(r.percentual, 20);
    assert.equal(r.classificacao, "Baixa");
  });

  it("arredonda o percentual para inteiro", () => {
    const tres = vaga({ requisitos: ["a", "b", "c"] });
    assert.equal(tres.calcularCompatibilidade(["a"]).percentual, 33);
    assert.equal(tres.calcularCompatibilidade(["a", "b"]).percentual, 67);
  });

  it("normaliza habilidades com caixa mista, espaços e duplicatas", () => {
    const r = v.calcularCompatibilidade(["  JAVASCRIPT", "javascript ", "Html", "HTML"]);
    assert.equal(r.percentual, 40);
    assert.deepEqual(r.encontradas, ["javascript", "html"]);
  });

  it("lista de habilidades vazia ou inválida resulta em 0% sem exceção", () => {
    for (const entrada of [[], undefined, null, "html", [null, ""]]) {
      const r = v.calcularCompatibilidade(entrada);
      assert.equal(r.percentual, 0);
      assert.equal(r.classificacao, "Baixa");
      assert.equal(r.faltantes.length, 5);
    }
  });

  it("vaga sem requisitos resulta em 0% (sem divisão por zero)", () => {
    assert.equal(vaga({ requisitos: [] }).calcularCompatibilidade(["html"]).percentual, 0);
  });

  it("não altera os requisitos da vaga nem a entrada", () => {
    const entrada = ["HTML"];
    v.calcularCompatibilidade(entrada);
    assert.deepEqual(entrada, ["HTML"]);
    assert.ok(Object.isFrozen(v.requisitos));
  });
});

describe("Herança VagaFrontEnd extends Vaga (RN05)", () => {
  const requisitos = ["JavaScript", "HTML", "CSS", "Git"];
  const fe = vagaFE({ id: "fe", stackPrincipal: " JavaScript ", requisitos });
  const geral = vaga({ id: "geral", requisitos });

  it("é instância de VagaFrontEnd e de Vaga", () => {
    assert.ok(fe instanceof VagaFrontEnd);
    assert.ok(fe instanceof Vaga);
    assert.equal(fe.stackPrincipal, "javascript");
  });

  it("aplica peso 2 à stack principal (60% vs 50% da base)", () => {
    const habilidades = ["javascript", "html"];
    assert.equal(fe.calcularCompatibilidade(habilidades).percentual, 60);
    assert.equal(geral.calcularCompatibilidade(habilidades).percentual, 50);
  });

  it("penaliza a ausência da stack principal", () => {
    const r = fe.calcularCompatibilidade(["html", "css", "git"]);
    assert.equal(r.percentual, 60);
    assert.deepEqual(r.faltantes, ["javascript"]);
  });

  it("comporta-se como a base quando a stack não está nos requisitos", () => {
    const semStack = vagaFE({ stackPrincipal: "vue", requisitos });
    assert.equal(semStack.calcularCompatibilidade(["javascript", "html"]).percentual, 50);
  });

  it("é usada polimorficamente por analisarVagas", () => {
    const [r] = analisarVagas({ habilidades: ["javascript", "html"] }, [fe]);
    assert.equal(r.percentual, 60);
  });
});

describe("criarVagas e buscarVagaPorId", () => {
  it("instancia a classe correta conforme tipo, usando dados do JSON", async () => {
    const json = JSON.parse(await readFile(new URL("../assets/data/vagas.json", import.meta.url), "utf8"));
    const vagas = criarVagas(json.vagas);
    assert.equal(vagas.length, 6);
    for (const [i, item] of json.vagas.entries()) {
      assert.equal(vagas[i] instanceof VagaFrontEnd, item.tipo === "frontend", item.id);
    }
  });

  it("ignora itens nulos e entradas que não são array", () => {
    assert.equal(criarVagas([null, 1, { ...base, id: "ok", requisitos: ["html"] }]).length, 1);
    assert.deepEqual(criarVagas(undefined), []);
  });

  it("não altera os objetos de origem", () => {
    const item = { ...base, id: "x", tipo: "frontend", stackPrincipal: "CSS", requisitos: [" CSS "] };
    const copia = structuredClone(item);
    criarVagas([item]);
    assert.deepEqual(item, copia);
  });

  it("encontra vaga por id ou retorna null", () => {
    const vagas = criarVagas([{ ...base, id: "a", requisitos: ["x"] }, { ...base, id: "b", requisitos: ["y"] }]);
    assert.equal(buscarVagaPorId(vagas, "b")?.id, "b");
    assert.equal(buscarVagaPorId(vagas, "z"), null);
    assert.equal(buscarVagaPorId(null, "a"), null);
  });
});

describe("Ordenação, desempate e melhor vaga (RN04)", () => {
  const requisitos = ["html", "css"];
  const candidato = { experienciaMeses: 8, habilidades: ["html"] };

  it("ordena por percentual decrescente", () => {
    const vagas = [vaga({ id: "baixa", requisitos: ["x", "y", "html"] }), vaga({ id: "alta", requisitos: ["html"] })];
    assert.deepEqual(analisarVagas(candidato, vagas).map((r) => r.vaga.id), ["alta", "baixa"]);
  });

  it("no empate, prioriza a vaga cuja experiência mínima o candidato atende", () => {
    const vagas = [
      vaga({ id: "exige-24", experienciaMinimaMeses: 24, requisitos }),
      vaga({ id: "exige-0", experienciaMinimaMeses: 0, requisitos }),
    ];
    assert.equal(encontrarMelhorVaga(candidato, vagas).vaga.id, "exige-0");
  });

  it("persistindo o empate, prioriza a experiência mínima mais próxima", () => {
    const vagas = [
      vaga({ id: "exige-0", experienciaMinimaMeses: 0, requisitos }),
      vaga({ id: "exige-6", experienciaMinimaMeses: 6, requisitos }),
    ];
    assert.equal(encontrarMelhorVaga(candidato, vagas).vaga.id, "exige-6");
  });

  it("empate total mantém a ordem original", () => {
    const vagas = [vaga({ id: "primeira", requisitos }), vaga({ id: "segunda", requisitos })];
    assert.deepEqual(analisarVagas(candidato, vagas).map((r) => r.vaga.id), ["primeira", "segunda"]);
  });

  it("experiência inválida é tratada como 0", () => {
    const vagas = [
      vaga({ id: "exige-6", experienciaMinimaMeses: 6, requisitos }),
      vaga({ id: "exige-0", experienciaMinimaMeses: 0, requisitos }),
    ];
    const r = encontrarMelhorVaga({ experienciaMeses: "dez", habilidades: ["html"] }, vagas);
    assert.equal(r.vaga.id, "exige-0");
  });

  it("catálogo real cobre as 3 faixas e aplica o desempate esperado", async () => {
    const json = JSON.parse(await readFile(new URL("../assets/data/vagas.json", import.meta.url), "utf8"));
    const ana = { experienciaMeses: 8, habilidades: ["HTML", "css", "JavaScript", "git"] };
    const resultados = analisarVagas(ana, criarVagas(json.vagas));

    assert.deepEqual(
      resultados.map((r) => [r.vaga.id, r.percentual]),
      [["fe-jr-001", 100], ["fe-jr-004", 75], ["est-003", 75], ["fe-jr-002", 67], ["est-006", 60], ["fe-jr-005", 20]],
    );
    assert.deepEqual(new Set(resultados.map((r) => r.classificacao)), new Set(["Alta", "Média", "Baixa"]));
  });
});

describe("recomendarEstudos (RN07)", () => {
  const candidato = { habilidades: ["html"] };
  const vagas = [
    vaga({ requisitos: ["html", "react", "git"] }),
    vaga({ requisitos: ["react", "typescript"] }),
    vaga({ requisitos: ["git", "react", "acessibilidade"] }),
  ];

  it("ordena por frequência e desempata alfabeticamente", () => {
    assert.deepEqual(recomendarEstudos(analisarVagas(candidato, vagas)), [
      { habilidade: "react", frequencia: 3 },
      { habilidade: "git", frequencia: 2 },
      { habilidade: "acessibilidade", frequencia: 1 },
    ]);
  });

  it("respeita o limite informado", () => {
    assert.equal(recomendarEstudos(analisarVagas(candidato, vagas), 1).length, 1);
  });

  it("retorna lista vazia quando nada falta ou a entrada é inválida", () => {
    assert.deepEqual(recomendarEstudos(analisarVagas({ habilidades: ["html"] }, [vaga({ requisitos: ["html"] })])), []);
    assert.deepEqual(recomendarEstudos([]), []);
    assert.deepEqual(recomendarEstudos(undefined), []);
    assert.deepEqual(recomendarEstudos([null, { faltantes: "x" }]), []);
  });

  it("trata nomes como __proto__ como dados comuns", () => {
    const r = recomendarEstudos([{ faltantes: ["__proto__", "constructor"] }]);
    assert.deepEqual(r.map((x) => x.habilidade), ["__proto__", "constructor"]);
    assert.equal({}.polluted, undefined);
  });
});

describe("Callback e closure (RN06)", () => {
  it("invoca o callback uma vez com os mesmos resultados retornados", () => {
    const chamadas = [];
    const retorno = analisarVagas({ habilidades: ["html"] }, [vaga({ requisitos: ["html"] })], (r) => chamadas.push(r));
    assert.equal(chamadas.length, 1);
    assert.equal(chamadas[0], retorno);
    assert.equal(chamadas[0][0].percentual, 100);
  });

  it("ignora callback que não é função", () => {
    assert.doesNotThrow(() => analisarVagas({}, [], "não é função"));
  });

  it("contadores são isolados e o estado não é acessível de fora", () => {
    const a = criarContadorAnalises();
    const b = criarContadorAnalises();
    assert.equal(a.incrementar(), 1);
    assert.equal(a.incrementar(), 2);
    assert.equal(b.obter(), 0);
    assert.equal(a.obter(), 2);
    assert.deepEqual(Object.keys(a).sort(), ["incrementar", "obter"]);
    assert.equal(a.total, undefined);
  });
});

describe("Defensivo e imutabilidade", () => {
  it("lista de vagas vazia retorna resultado seguro", () => {
    let recebido;
    assert.deepEqual(analisarVagas({ habilidades: ["html"] }, [], (r) => { recebido = r; }), []);
    assert.deepEqual(recebido, []);
    assert.equal(encontrarMelhorVaga({ habilidades: ["html"] }, []), null);
    assert.deepEqual(recomendarEstudos(analisarVagas({}, [])), []);
  });

  it("entradas ausentes ou inválidas não lançam exceção", () => {
    assert.deepEqual(analisarVagas(undefined, undefined), []);
    assert.deepEqual(analisarVagas(null, [null, {}, "vaga"]), []);
    assert.equal(encontrarMelhorVaga(null, null), null);
  });

  it("não muta o array de vagas nem o candidato", () => {
    const vagas = [vaga({ id: "a", requisitos: ["x"] }), vaga({ id: "b", requisitos: ["html"] })];
    const ordemOriginal = vagas.map((v) => v.id);
    const candidato = { nome: "Ana", experienciaMeses: 3, habilidades: [" HTML ", "html"] };
    const copia = structuredClone(candidato);

    const resultados = analisarVagas(Object.freeze(candidato), Object.freeze(vagas));

    assert.equal(resultados[0].vaga.id, "b");
    assert.deepEqual(vagas.map((v) => v.id), ordemOriginal);
    assert.deepEqual(candidato, copia);
  });

  it("strings com marcação são tratadas como texto literal", () => {
    const payload = "<img src=x onerror=alert(1)>";
    const r = vaga({ requisitos: [payload] }).calcularCompatibilidade([payload.toUpperCase()]);
    assert.deepEqual(r.encontradas, [payload]);
  });
});
