// Tests du moteur : node --test tests/moteur.test.js
// Cas chiffrés tirés de la notice 2041 (exemples § 9.8 et 9.9), du cours et du cas IFI du groupe.
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../moteur.js');

// Dossier avec un salaire net déjà connu (frais réels à 0 : pas d'abattement de 10 %)
function dossier(an, foyer, salaireNet, autres) {
  const d = M.dossierVide(an || '2025');
  Object.assign(d.foyer, foyer || {});
  d.revenus.d1.salaires = salaireNet || 0;
  d.revenus.d1.fraisReelsOption = true;
  if (autres) autres(d);
  return d;
}
const proche = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= (tol == null ? 0.01 : tol), `${msg || ''} attendu ${b}, obtenu ${a}`);

test('barème : couple, 3 parts, 99 000 € (plafonnement du QF)', () => {
  const r = M.calculer(dossier('2025', { situation: 'marie', enfants: 2 }, 99000));
  assert.equal(r.parts.total, 3);
  assert.equal(r.impot.plafonneQF, true);
  proche(r.impot.brut, 12293.98);
  assert.equal(r.impot.net, 12294);
});

test('barème : couple, 5 parts, 261 620 €', () => {
  const r = M.calculer(dossier('2025', { situation: 'marie', enfants: 4 }, 261620));
  assert.equal(r.parts.total, 5);
  assert.equal(r.impot.net, 64023);
});

test('décote : 1 part, 17 596 € (limite d\'exonération)', () => {
  const r = M.calculer(dossier('2025', {}, 17596));
  proche(r.impot.brut, 659.56);
  proche(r.impot.decote, 598.55);
  assert.equal(r.impot.net, 61);
});

test('décote : couple + 2 enfants, 60 000 €', () => {
  const r = M.calculer(dossier('2025', { situation: 'marie', enfants: 2 }, 60000));
  proche(r.impot.brut, 2772);
  proche(r.impot.decote, 228.67);
  assert.equal(r.impot.net, 2543);
});

test('décote : couple, 50 000 €', () => {
  const r = M.calculer(dossier('2025', { situation: 'pacse' }, 50000));
  proche(r.impot.brut, 2948);
  proche(r.impot.decote, 149.03);
  assert.equal(r.impot.net, 2799);
});

test('salaires : abattement de 10 % plafonné et minimum', () => {
  const d = M.dossierVide('2025');
  d.revenus.d1.salaires = 200000;
  let r = M.calculer(d);
  assert.equal(r.rni, 200000 - 14555);
  d.revenus.d1.salaires = 3000;
  r = M.calculer(d);
  assert.equal(r.rni, 3000 - 509);
});

test('parts : parent isolé, case T, 1 enfant = 2 parts', () => {
  const r = M.calculer(dossier('2025', { situation: 'celibataire', parentIsole: true, enfants: 1 }, 40000));
  assert.equal(r.parts.total, 2);
});

test('parts : couple, 3 enfants dont 1 invalide = 4,5 parts', () => {
  const r = M.calculer(dossier('2025', { situation: 'marie', enfants: 3, enfantsInvalides: 1 }, 40000));
  assert.equal(r.parts.total, 4.5);
});

test('parts : enfants en résidence alternée après les enfants à charge exclusive', () => {
  const r = M.calculer(dossier('2025', { situation: 'marie', enfants: 2, enfantsAlternes: 1 }, 40000));
  assert.equal(r.parts.total, 3.5);
});

test('crédit remboursable : emploi à domicile sans impôt donne une restitution', () => {
  const r = M.calculer(dossier('2025', {}, 10000, d => { d.niches.emploiDomicile = 4000; }));
  assert.equal(r.impot.brut, 0);
  assert.ok(r.impot.net < 0, 'net négatif attendu');
  assert.equal(r.impot.net, -2000);
});

test('réduction non remboursable : perdue faute d\'impôt', () => {
  const r = M.calculer(dossier('2025', {}, 10000, d => { d.niches.dons66 = 1000; }));
  assert.equal(r.impot.net, 0);
  const n = r.niches.find(x => x.id === 'dons66');
  assert.equal(n.retenu, 0);
  assert.ok(n.perdu > 0);
});

test('plafonnement global : 10 000 € pour les niches ordinaires', () => {
  const r = M.calculer(dossier('2025', { situation: 'marie' }, 300000, d => {
    d.niches.emploiDomicile = 12000;   // 6 000 €
    d.niches.fcpi = 24000;             // 6 000 €
  }));
  assert.equal(r.plafonnementGlobal.depasse, true);
  proche(r.plafonnementGlobal.retenu, 10000);
  proche(r.plafonnementGlobal.ecrete, 2000);
});

test('plafonnement global : 18 000 € avec l\'outre-mer (Girardin compté à 44 %)', () => {
  const r = M.calculer(dossier('2025', { situation: 'marie' }, 400000, d => {
    d.niches.emploiDomicile = 12000;   // 6 000 €
    d.niches.girardin = 30000;         // compte pour 13 200 €
  }));
  assert.equal(r.plafonnementGlobal.depasse, true);
  proche(r.plafonnementGlobal.retenu, 18000);
});

test('niches hors plafond : dons et Malraux non écrêtés', () => {
  const r = M.calculer(dossier('2025', { situation: 'marie' }, 300000, d => {
    d.niches.dons66 = 20000;
    d.niches.malraux = 100000;
  }));
  assert.equal(r.plafonnementGlobal.depasse, false);
  proche(r.impot.reductions, 20000 * 0.66 + 30000);
});

test('Coluche 2025 : plafond 1 000 €, excédent à 66 %', () => {
  const r = M.calculer(dossier('2025', {}, 60000, d => { d.niches.donsColuche = 1500; }));
  const c = r.niches.find(x => x.id === 'donsColuche');
  proche(c.avantage, 750);
  const d66 = r.niches.find(x => x.id === 'dons66');
  proche(d66.avantage, 500 * 0.66);
});

test('PER : déduction plafonnée', () => {
  const r = M.calculer(dossier('2025', {}, 50000, d => { d.niches.per1 = 20000; d.charges.plafondPer1 = 8000; }));
  assert.equal(r.rni, 42000);
});

test('plus-values : option barème contre PFU (cours)', () => {
  const base = M.calculer(dossier('2025', {}, 50000));
  const opt = M.calculer(dossier('2025', {}, 50000, d => {
    d.capitaux.plusValues = 20000; d.capitaux.abattementDureeDetention = 10000; d.capitaux.optionBareme = true;
  }));
  assert.equal(opt.impot.net - base.impot.net, 3000);
  proche(opt.ps.total, 3720);
  proche(opt.ps.csgDeductibleAnSuivant, 1360);
  const pfu = M.calculer(dossier('2025', {}, 50000, d => { d.capitaux.plusValues = 20000; d.capitaux.abattementDureeDetention = 10000; }));
  assert.equal(pfu.impot.net - base.impot.net, 2560);
});

test('prélèvements sociaux : 17,2 % en 2025, 18,6 % en 2026 sur les dividendes', () => {
  const a = M.calculer(dossier('2025', {}, 30000, d => { d.capitaux.dividendes = 1000; }));
  const b = M.calculer(dossier('2026', {}, 30000, d => { d.capitaux.dividendes = 1000; }));
  proche(a.ps.total, 172);
  proche(b.ps.total, 186);
});

test('déficit foncier : imputation sur le revenu global limitée à 10 700 €', () => {
  const r = M.calculer(dossier('2025', {}, 60000, d => {
    Object.assign(d.foncier, { regime: 'reel', recettes: 10000, charges: 25000, interets: 2000 });
  }));
  assert.equal(r.revenus.deficitFoncier, 10700);
  assert.equal(r.rni, 60000 - 10700);
});

test('micro-BIC avec versement libératoire : taux effectif', () => {
  const r = M.calculer(dossier('2025', {}, 30000, d => { d.revenus.microBicVente = 20000; d.revenus.versementLiberatoire = true; }));
  proche(r.impot.impositionsForfaitaires, 200);
  assert.equal(r.rni, 30000);
  const sans = M.calculer(dossier('2025', {}, 30000));
  assert.ok(r.impot.brut > sans.impot.brut, 'le taux effectif doit augmenter l\'impôt au barème');
});

test('PER : case « aucun versement ces 3 années » ajoute les plafonds non utilisés (minimum légal)', () => {
  const base = d => { d.niches.per1 = 15000; };
  const sans = M.calculer(dossier('2025', {}, 20000, base));
  const avec = M.calculer(dossier('2025', {}, 20000, d => { base(d); d.charges.perReport1 = true; }));
  const p0 = sans.niches.find(n => n.id === 'per1'), p1 = avec.niches.find(n => n.id === 'per1');
  assert.equal(p0.plafondSaisie, 4637);
  assert.equal(p1.plafondSaisie, 4637 + 4114 + 4114 + 4399);
  assert.equal(p1.plafondPer.report, 12627);
  assert.equal(p1.retenu, 15000);
  assert.equal(avec.rni, 20000 - 15000);
  // Le plafond de l'avis d'impôt prime sur l'estimation
  const avis = M.calculer(dossier('2025', {}, 20000, d => { base(d); d.charges.perReport1 = true; d.charges.plafondPer1 = 9000; }));
  assert.equal(avis.niches.find(n => n.id === 'per1').plafondSaisie, 9000);
  // Revenus 2026 : plafonds 2023, 2024, 2025
  const r26 = M.calculer(dossier('2026', {}, 20000, d => { base(d); d.charges.perReport1 = true; }));
  assert.equal(r26.niches.find(n => n.id === 'per1').plafondSaisie, 4710 + 4114 + 4399 + 4637);
});

test('indépendants : micro-BNC par déclarant, abattement minimum de 305 € chacun', () => {
  const r = M.calculer(dossier('2025', { situation: 'marie' }, 0, d => { d.revenus.d1.microBnc = 400; d.revenus.d2.microBnc = 400; }));
  proche(r.revenus.micro, 190);
  assert.ok(r.revenus.detail.some(x => /Micro-BNC, déclarant 2/.test(x.libelle)));
  // Revenus d'activité du déclarant 2 : plafond PER calculé sur ses propres revenus
  const r2 = M.calculer(dossier('2025', { situation: 'pacse' }, 0, d => { d.revenus.d2.microBnc = 200000; d.niches.per2 = 50000; }));
  proche(r2.niches.find(n => n.id === 'per2').plafondSaisie, 13200);
  // Célibataire : le déclarant 2 est ignoré
  const r3 = M.calculer(dossier('2025', {}, 0, d => { d.revenus.d2.microBnc = 10000; }));
  assert.equal(r3.revenus.micro, 0);
});

test('indépendants : BNC non professionnels et déclaration contrôlée', () => {
  const r = M.calculer(dossier('2025', {}, 0, d => { d.revenus.d1.microBncNonPro = 10000; }));
  proche(r.revenus.micro, 6600);
  const l = r.ps.lignes.find(x => x.libelle === 'BNC non professionnels');
  proche(l.montant, 6600 * 0.186);
  const c = M.calculer(dossier('2025', {}, 0, d => { d.revenus.d1.bncControle = 12000; d.niches.per1 = 5000; }));
  proche(c.revenus.micro, 12000);
  assert.equal(c.niches.find(n => n.id === 'per1').plafondSaisie, 4637);
  assert.equal(c.ps.lignes.length, 0);
});

test('indépendants : personne à charge en micro-BIC avec versement libératoire (colonne 5VA)', () => {
  const r = M.calculer(dossier('2025', {}, 30000, d => { d.revenus.pac.microBicVente = 5000; d.revenus.pac.versementLiberatoire = true; }));
  proche(r.impot.impositionsForfaitaires, 50);
  assert.equal(r.rni, 30000);
});

test('anciennes sauvegardes : micro-entreprise du foyer rattachée au déclarant 1', () => {
  const n = M.normaliser({ annee: '2025', revenus: { microBnc: 8000, versementLiberatoire: true, d1: { salaires: 1000 } } });
  assert.equal(n.revenus.d1.microBnc, 8000);
  assert.equal(n.revenus.d1.versementLiberatoire, true);
  assert.equal(n.revenus.d1.salaires, 1000);
  assert.ok(!('microBnc' in n.revenus));
});

test('cascade : les montants s\'additionnent', () => {
  const r = M.calculer(dossier('2025', { situation: 'marie', enfants: 2, enfantsMoins6: 1, enfantsCollege: 1 }, 74000, d => {
    d.capitaux.dividendes = 1200; d.capitaux.interets = 600;
    Object.assign(d.niches, { emploiDomicile: 3000, garde: 2000, donsColuche: 400, per1: 3000 });
  }));
  const i = r.impot;
  proche(i.brut - i.decote - i.reductions + i.impositionsForfaitaires + i.cehr + i.cdhr - i.credits, i.net, 0.5);
});

test('CEHR : 3 % au-delà de 250 000 € pour une personne seule', () => {
  const r = M.calculer(dossier('2025', {}, 300000));
  assert.ok(r.impot.cehr >= 1500 - 1 && r.impot.cehr <= 1500 + 1, 'CEHR ' + r.impot.cehr);
});

test('années : 2025 voté, 2026 projet, Coluche 2026 à 2 000 €', () => {
  const ids = M.annees().map(a => a.id);
  assert.deepEqual(ids, ['2025', '2026']);
  const r = M.calculer(dossier('2026', {}, 60000, d => { d.niches.donsColuche = 2000; }));
  proche(r.niches.find(x => x.id === 'donsColuche').avantage, 1500);
});

test('IFI : 1 350 000 € avec décote', () => {
  assert.equal(M.ifi({ autresImmeubles: 1350000 }).ifiNet, 2225);
});

test('IFI : cas Larochelle du groupe', () => {
  const x = {
    residencePrincipale: 1300000, autresImmeubles: 910000, nuePropriete: 840000, boisForetsGfa: 100000,
    partsSciScpi: 100000, ucImmobilieres: 62000, dettesRP: 100000, autresDettes: 160000, taxesFoncieres: 7000
  };
  const a = M.ifi(x);
  assert.equal(a.patrimoineNet, 2580000);
  assert.equal(a.ifiNet, 11490);
  const b = M.ifi(Object.assign({}, x, { integrerIfiAuPassif: true }));
  assert.equal(b.ifiNet, 11380);
});

test('IFI : un don de 15 320 € annule l\'IFI de 11 490 €', () => {
  const r = M.ifi({ autresImmeubles: 2847000 - 910000, residencePrincipale: 1300000, dettesRP: 100000, autresDettes: 160000, taxesFoncieres: 7000, dons: 15320, boisForetsGfa: 0 });
  assert.equal(r.ifiNet, 0);
});

test('pistes : renvoie une liste triée par gain', () => {
  const p = M.pistes(dossier('2025', {}, 50000));
  assert.ok(Array.isArray(p));
  for (let k = 1; k < p.length; k++) assert.ok(p[k - 1].gain >= p[k].gain);
});

test('robustesse : dossier vide et saisies texte', () => {
  const r = M.calculer({});
  assert.equal(r.impot.net, 0);
  const d = M.dossierVide('2025');
  d.revenus.d1.salaires = '30 000,50';
  const r2 = M.calculer(d);
  assert.ok(r2.rni > 0);
});

/* ---------- Ajouts du 06/12/2026 ---------- */

test('revenus exceptionnels : système du quotient de 4', () => {
  const sans = M.calculer(dossier('2025', {}, 40000));
  const avec = M.calculer(dossier('2025', {}, 40000, d => { d.revenus.exceptionnels = 20000; }));
  const ref = M.calculer(dossier('2025', {}, 45000)); // revenu ordinaire + 1/4 des revenus exceptionnels
  proche(avec.impot.quotientExceptionnels, 4 * (ref.impot.brut - sans.impot.brut), 0.05);
  proche(avec.impot.brut, sans.impot.brut + avec.impot.quotientExceptionnels, 0.05);
  // plus favorable que l'imposition ordinaire
  const ordinaire = M.calculer(dossier('2025', {}, 60000));
  assert.ok(avec.impot.brut <= ordinaire.impot.brut);
  assert.equal(avec.rfr, sans.rfr + 20000);
});

test('LMNP au réel : amortissement limité au résultat, excédent reporté', () => {
  const r = M.calculer(dossier('2025', {}, 30000, d => {
    d.revenus.meubleRegime = 'reel';
    d.revenus.lmnpReel = { recettes: 12000, charges: 4000, amortissements: 10000, deficitsAnterieurs: 0 };
    d.revenus.meubleClasse = 9000; // ignoré au réel
  }));
  assert.equal(r.revenus.lmnp.amortissementsUtilises, 8000);
  assert.equal(r.revenus.lmnp.amortissementsReportes, 2000);
  assert.equal(r.revenus.lmnp.net, 0);
  assert.equal(r.rni, 30000);
});

test('LMNP au réel : le déficit ne touche pas le revenu global', () => {
  const r = M.calculer(dossier('2025', {}, 30000, d => {
    d.revenus.meubleRegime = 'reel';
    d.revenus.lmnpReel = { recettes: 5000, charges: 8000, amortissements: 3000, deficitsAnterieurs: 1000 };
  }));
  assert.equal(r.rni, 30000);
  assert.equal(r.revenus.lmnp.deficitAnnee, 3000);
  assert.equal(r.revenus.lmnp.deficitsReportables, 4000);
  assert.equal(r.revenus.lmnp.amortissementsReportes, 3000);
});

test('PER : la mutualisation (6QR) prend le plafond libre du conjoint', () => {
  const base = d => {
    d.foyer.situation = 'marie';
    d.revenus.d2.salaires = 20000; d.revenus.d2.fraisReelsOption = true;
    d.charges.plafondPer1 = 5000; d.charges.plafondPer2 = 4000;
    d.niches.per1 = 8000; d.niches.per2 = 1000;
  };
  const sans = M.calculer(dossier('2025', {}, 60000, base));
  const avec = M.calculer(dossier('2025', {}, 60000, d => { base(d); d.charges.perMutualisation = true; }));
  assert.equal(sans.niches.find(n => n.id === 'per1').retenu, 5000);
  assert.equal(avec.niches.find(n => n.id === 'per1').retenu, 8000);
  assert.equal(avec.niches.find(n => n.id === 'per2').retenu, 1000);
  assert.equal(sans.rni - avec.rni, 3000);
});

test('BNC : déficit professionnel sur le revenu global, déficits non pro antérieurs sur les BNC non pro', () => {
  const r = M.calculer(dossier('2025', {}, 30000, d => { d.revenus.d1.bncDeficit = 4000; }));
  assert.equal(r.rni, 26000);
  const r2 = M.calculer(dossier('2025', {}, 30000, d => { d.revenus.d1.microBncNonPro = 10000; d.revenus.deficitsBncNonProAnterieurs = 20000; }));
  assert.equal(r2.rni, 30000);
  assert.equal(r2.ps.lignes.filter(l => l.libelle === 'BNC non professionnels').length, 0);
});

test('plus-value immobilière : abattements, surtaxe et exonérations', () => {
  const pv = M.plusValueImmo({ prixCession: 300000, fraisCession: 5000, prixAcquisition: 150000, fraisAcquisition: null, forfaitTravaux: true, annees: 12 }, '2025');
  assert.equal(pv.pvBrute, 111250); // 295 000 - (150 000 × 1,225)
  proche(pv.abattIR, 0.42); proche(pv.abattPS, 0.1155);
  assert.equal(pv.baseIR, 64525);
  proche(pv.surtaxe, 1290.5);
  const p22 = M.plusValueImmo({ prixCession: 300000, prixAcquisition: 100000, annees: 22 }, '2025');
  assert.equal(p22.ir, 0); assert.ok(p22.ps > 0);
  assert.equal(M.plusValueImmo({ prixCession: 300000, prixAcquisition: 100000, annees: 30 }, '2025').total, 0);
  assert.equal(M.plusValueImmo({ prixCession: 300000, prixAcquisition: 100000, annees: 3, residencePrincipale: true }, '2025').exoneree, true);
  // entre dans le revenu fiscal de référence
  const r = M.calculer(dossier('2025', {}, 30000, d => { d.pvImmo = { prixCession: 300000, fraisCession: 5000, prixAcquisition: 150000, forfaitTravaux: true, annees: 12 }; }));
  assert.equal(r.rfr, 30000 + 64525);
});

test('rattachement : comparaison des deux foyers', () => {
  const d = M.dossierVide('2025');
  Object.assign(d.foyer, { situation: 'marie', enfants: 2, enfantsSup: 1 });
  d.revenus.d1.salaires = 55000; d.revenus.d2.salaires = 40000; d.revenus.pac.salaires = 9000;
  d.rattachement.pension = 4000;
  const r = M.rattachement(d);
  assert.equal(r.possible, true);
  assert.equal(r.rattache.parents.parts, 3);
  assert.equal(r.seul.parents.parts, 2.5);
  assert.equal(r.pension.deduite, 4000);
  assert.equal(r.rattache.total, M.calculer(d).impot.aPayer);
  assert.equal(r.ecart, r.seul.total - r.rattache.total);
  assert.equal(M.rattachement(M.dossierVide('2025')).possible, false);
});

test('autres années : une ligne par année, niches propres à une année signalées', () => {
  const d = dossier('2025', {}, 40000, x => { x.niches.donsChido = 500; });
  const l = M.autresAnnees(d);
  assert.deepEqual(l.map(x => x.annee), M.annees().map(a => a.id));
  assert.equal(l.find(x => x.courante).aPayer, M.calculer(d).impot.aPayer);
  const autre = l.find(x => !x.courante);
  if (autre) assert.ok(autre.ignorees.length >= 1);
});

test('prélèvement à la source : taux du foyer, célibataire salarié', () => {
  const d = M.dossierVide('2025');
  d.revenus.d1.salaires = 30000;
  const p = M.pas(d), r = M.calculer(d);
  proche(p.taux, Math.round(r.impot.apresDecote / 30000 * 1000) / 1000, 0.0001, 'taux');
  assert.equal(p.mensuel.total, Math.round(p.taux * 30000 / 12));
  assert.equal(p.individualise, null);
  // grille neutre : 2 500 €/mois, tranche « moins de 2 738 € »
  assert.equal(p.neutre.d1.taux, 0.053);
});

test('prélèvement à la source : taux individualisé, total du foyer conservé', () => {
  const d = M.dossierVide('2025');
  d.foyer.situation = 'marie';
  d.revenus.d1.salaires = 50000; d.revenus.d2.salaires = 20000;
  const p = M.pas(d);
  assert.equal(p.individualise.bas, 'd2');
  assert.ok(p.individualise.d2 <= p.taux, 'le plus bas revenu a un taux inférieur ou égal');
  assert.ok(p.individualise.d1 >= p.taux);
  const totalInd = p.individualise.d1 * 50000 + p.individualise.d2 * 20000;
  proche(totalInd, p.taux * 70000, 100, 'impôt total prélevé');
});

test('prélèvement à la source : solde, versement libératoire exclu, revenus exceptionnels hors taux', () => {
  const d = M.dossierVide('2025');
  d.revenus.d1.salaires = 30000;
  d.pas.preleve = 1000; d.pas.avanceRecue = 50;
  let p = M.pas(d), r = M.calculer(d);
  assert.equal(p.solde, Math.round(r.impot.net - 1000 + 50));
  // micro-entreprise au versement libératoire : impôt déjà payé, hors solde et hors acompte
  const v = M.dossierVide('2025');
  v.revenus.d1.salaires = 30000;
  v.revenus.d1.microBnc = 10000; v.revenus.d1.versementLiberatoire = true;
  const pv = M.pas(v), rv = M.calculer(v);
  assert.ok(rv.pasBase.versementLiberatoire > 0 && rv.pasBase.vlImpot > 0);
  assert.equal(pv.acompte, 0);
  assert.equal(pv.solde, Math.round(rv.impot.net - rv.pasBase.vlImpot));
  // revenus exceptionnels : le taux ne bouge pas
  const e = M.dossierVide('2025');
  e.revenus.d1.salaires = 30000; e.revenus.exceptionnels = 20000;
  assert.equal(M.pas(e).taux, p.taux);
});

test('prélèvement à la source : grille du taux neutre', () => {
  const g = (sal) => { const d = M.dossierVide('2025'); d.revenus.d1.salaires = sal * 12; return M.pas(d).neutre.d1.taux; };
  assert.equal(g(1600), 0);
  assert.equal(g(2000), 0.029);
  assert.equal(g(60000), 0.43);
});

test('paramètres : forfait d\'hébergement d\'un enfant majeur, meublé à 18,6 %', () => {
  const P = M._interne.params('2025');
  assert.equal(P.forfaitHebergementEnfant, 4075);
  assert.equal(P.ps.meuble, 0.186);
  assert.equal(P.ps.foncier, 0.172);
  const d = M.dossierVide('2025');
  d.foyer.enfants = 1; d.rattachement.heberge = true;
  const x = M.rattachement(d);
  assert.ok(!JSON.stringify(x).includes('Forfait non renseigné'));
});

// Outre-mer : réfaction de l'art. 197 I 3 CGI, avant la décote (BOI-IR-LIQ-20-30-10)
test('outre-mer : réfaction de 30 % en Guadeloupe, puis décote sur l\'impôt réduit', () => {
  const met = M.calculer(dossier('2025', {}, 30000));
  const gmr = M.calculer(dossier('2025', { zone: 'gmr' }, 30000));
  proche(met.impot.brut, 2103.99);
  assert.equal(met.impot.refactionDOM, 0);
  proche(gmr.impot.brut, 2103.99, 0.01, 'impôt brut affiché avant réfaction');
  proche(gmr.impot.refactionDOM, 631.2);
  const apres = 2103.99 - 631.2;
  proche(gmr.impot.decote, 897 - 0.4525 * apres, 0.01, 'décote calculée après la réfaction');
  proche(gmr.impot.apresDecote, apres - (897 - 0.4525 * apres), 0.02);
});

test('outre-mer : réfaction de 40 % plafonnée à 4 050 € en Guyane', () => {
  const met = M.calculer(dossier('2025', {}, 150000));
  const gy = M.calculer(dossier('2025', { zone: 'guyaneMayotte' }, 150000));
  assert.equal(gy.impot.refactionDOM, 4050);
  proche(met.impot.apresDecote - gy.impot.apresDecote, 4050, 0.02);
});

test('outre-mer : grille du taux neutre propre à chaque zone', () => {
  const d = M.dossierVide('2025');
  d.revenus.d1.salaires = 24000; // 2 000 € par mois
  assert.equal(M.pas(d).neutre.d1.taux, 0.029); // métropole, 1 928 à moins de 2 060 €
  d.foyer.zone = 'gmr';
  assert.equal(M.pas(d).neutre.d1.taux, 0.013); // 1 989 à moins de 2 191 €
  d.foyer.zone = 'guyaneMayotte';
  assert.equal(M.pas(d).neutre.d1.taux, 0); // moins de 2 008 €
});

test('foncier réel : cases 4BA, 4BB, 4BC et 4BD à reporter', () => {
  const d = dossier('2025', {}, 40000, x => {
    Object.assign(x.foncier, { regime: 'reel', recettes: 10000, charges: 20000, interets: 3000, deficitsAnterieurs: 500 });
  });
  const c = M.calculer(d).revenus.casesFoncier;
  assert.deepEqual(c, { '4BA': 0, '4BB': 2300, '4BC': 10700, '4BD': 500 });
  // intérêts supérieurs aux loyers : la part d'intérêts va en 4BB
  Object.assign(d.foncier, { recettes: 2000, charges: 5000, interets: 3000, deficitsAnterieurs: 0 });
  assert.deepEqual(M.calculer(d).revenus.casesFoncier, { '4BA': 0, '4BB': 1000, '4BC': 5000, '4BD': 0 });
  // bénéfice
  Object.assign(d.foncier, { recettes: 12000, charges: 2000, interets: 1000 });
  assert.deepEqual(M.calculer(d).revenus.casesFoncier, { '4BA': 9000, '4BB': 0, '4BC': 0, '4BD': 0 });
});

test('foncier micro : seule la case 4BE (loyers bruts)', () => {
  const d = dossier('2025', {}, 40000, x => { Object.assign(x.foncier, { regime: 'micro', recettes: 8000 }); });
  assert.deepEqual(M.calculer(d).revenus.casesFoncier, { '4BE': 8000, '4BD': 0 });
});

/* ------------------------------------------------------------------ */
/* Cas pratiques du cours de fiscalité (M2, revenus 2025) : le net     */
/* à payer doit retomber sur le corrigé et le simulateur officiel.     */
/* Sources : exercices corrigés de fiscalité patrimoniale (cours de M2).*/
/* ------------------------------------------------------------------ */
function casCours(foyer, rev, extra) {
  const d = M.dossierVide('2025');
  Object.assign(d.foyer, foyer);
  for (const k of Object.keys(rev || {})) Object.assign(d.revenus[k], rev[k]);
  for (const k of ['foncier', 'charges', 'niches']) if (extra && extra[k]) Object.assign(d[k], extra[k]);
  if (extra && extra.revenus) Object.assign(d.revenus, extra.revenus);
  return d;
}

test('cours, cas 1 : couple, 2 enfants, foncier réel, PER, crèche = 2 177 €', () => {
  const r = M.calculer(casCours({ situation: 'marie', enfants: 2, enfantsMoins6: 1 },
    { d1: { salaires: 30000 }, d2: { salaires: 35000 } },
    { foncier: { regime: 'reel', recettes: 15000 }, charges: { plafondPer2: 9000 }, niches: { per2: 3000, garde: 4000 } }));
  assert.equal(r.rbg, 73500); assert.equal(r.rni, 70500); assert.equal(r.parts.total, 3);
  proche(r.impot.avantCredits, 3927, 1); assert.equal(r.impot.credits, 1750); assert.equal(r.impot.net, 2177);
});

test('cours, cas 2A : enfant majeur rattaché = 2 993 €', () => {
  const r = M.calculer(casCours({ situation: 'marie', enfants: 1 },
    { d1: { salaires: 32000 }, d2: { salaires: 35000 } }, { niches: { donsColuche: 600 } }));
  assert.equal(r.rni, 60300); assert.equal(r.parts.total, 2.5);
  assert.equal(r.impot.reductions, 450); assert.equal(r.impot.net, 2993);
});

test('cours, cas 2B : pension de 7 200 € à l\'enfant majeur = 2 877 €', () => {
  const r = M.calculer(casCours({ situation: 'marie', enfantsMajeursRattachables: 1 },
    { d1: { salaires: 32000 }, d2: { salaires: 35000 } }, { niches: { donsColuche: 600, pensionEnfantMajeur: 7200 } }));
  assert.equal(r.rni, 53445); assert.equal(r.parts.total, 2); assert.equal(r.impot.net, 2877);
});

test('cours, cas 3 : couple, 3 enfants, BNC, plafonnement du QF = 15 453 €', () => {
  const r = M.calculer(casCours({ situation: 'marie', enfants: 3, enfantsCollege: 1, enfantsLycee: 1, enfantsSup: 1 },
    { d1: { salaires: 60000 }, d2: { bncControle: 80000 } }, { niches: { dons66: 500, emploiDomicile: 6000 } }));
  assert.equal(r.rni, 134000); assert.equal(r.parts.total, 4); assert.equal(r.impot.plafonneQF, true);
  assert.equal(r.impot.reductions, 727); assert.equal(r.impot.credits, 3000); assert.equal(r.impot.net, 15453);
});

test('cours, CORONA : frais réels, déficit foncier, PME, emploi à domicile = 6 413 €', () => {
  const r = M.calculer(casCours({ situation: 'marie', enfants: 3, enfantsLycee: 2, enfantsSup: 1, enfantsMajeursRattachables: 1 },
    { d1: { salaires: 60000, fraisReelsOption: true, fraisReels: 8200 }, d2: { bncControle: 80000 } },
    { foncier: { regime: 'reel', recettes: 1000, charges: 10000 },
      niches: { pensionEnfantMajeur: 5400, donsColuche: 400, dons66: 300, pme: 10000, emploiDomicile: 10000 } }));
  assert.equal(r.rni, 117400); assert.equal(r.parts.total, 4);
  assert.equal(r.impot.reductions, 2787); assert.equal(r.impot.credits, 5000); assert.equal(r.impot.net, 6413);
});

test('cours, NACORO : FCPI à 18 % (7GQ), plafond global des niches dépassé de 1 100 € = 50 053 €', () => {
  const r = M.calculer(casCours({ situation: 'marie', enfants: 4, enfantsCollege: 1, enfantsLycee: 1, enfantsSup: 2 },
    { d1: { salaires: 140000, microBnc: 12000 }, d2: { bncControle: 130000 } },
    { foncier: { regime: 'reel', recettes: 20000, charges: 8000, deficitsAnterieurs: 4300 }, revenus: { meubleClasse: 4000 },
      niches: { per1: 12000, donsColuche: 1000, dons66: 4000, emploiDomicile: 20000, pme: 10000, fcpi18: 10000 } }));
  assert.equal(r.rfr, 273620); assert.equal(r.rni, 261620); assert.equal(r.parts.total, 5);
  proche(r.impot.brut, 64023, 1);
  assert.equal(r.plafonnementGlobal.utilise, 11100); assert.equal(r.plafonnementGlobal.ecrete, 1100);
  assert.equal(r.impot.net, 50053);
  proche(r.ps.total, 1696, 1);
});

test('FCPI : 7GQ (18 %) et 7GR (25 %) partagent le plafond de 24 000 € d\'un couple', () => {
  const r = M.calculer(dossier('2025', { situation: 'marie' }, 200000, d => { d.niches.fcpi18 = 20000; d.niches.fcpi = 10000; }));
  const g = id => r.niches.find(n => n.id === id);
  // l'ordre de la liste sert 7GR d'abord : 10 000 à 25 %, puis 14 000 à 18 %
  proche(g('fcpi').avantage + g('fcpi18').avantage, 2500 + 2520);
});

test('personnes à charge : une colonne par enfant, exonération étudiante et abattement de 10 % chacun', () => {
  const foyer = { situation: 'marie', enfants: 2, enfantsSup: 2 };
  const base = { d1: { salaires: 40000 }, d2: { salaires: 40000 } };
  const deux = M.calculer(casCours(foyer, Object.assign({ pac: { salaires: 6000, etudiant: true }, pac2: { salaires: 6000, etudiant: true } }, base)));
  const une = M.calculer(casCours(foyer, Object.assign({ pac: { salaires: 12000, etudiant: true } }, base)));
  // Deux colonnes : chacun 6 000 − 5 405 = 595, abattement minimum 509, reste 86, soit 172 pour les deux
  // Une colonne : 12 000 − 5 405 = 6 595, abattement 659,50, reste 5 935,50
  assert.equal(Math.round(deux.rbg), 72172);
  assert.equal(Math.round(une.rbg), 77936);
  // Le prélèvement à la source compte les salaires des deux colonnes
  const sans = M.calculer(casCours(foyer, base)).pasBase.membres.pac.ras;
  const avec = M.calculer(casCours(foyer, Object.assign({ pac: { salaires: 6000 }, pac2: { salaires: 6000 } }, base))).pasBase.membres.pac.ras;
  assert.equal(sans, 0);
  assert.equal(avec, 12000);
});

test('anciennes sauvegardes sans colonnes 2 et 3 : relues sans erreur', () => {
  const d = M.dossierVide('2025');
  delete d.revenus.pac2; delete d.revenus.pac3;
  d.revenus.d1.salaires = 30000;
  const r = M.calculer(d);
  assert.equal(Math.round(r.rbg), 27000);
});

// Gérants majoritaires (art. 62 CGI, cases 1GB à 1JB) : même catégorie que les salaires, payés par acompte
test('gérant art. 62 : même impôt qu\'un salaire, un seul abattement de 10 %', () => {
  const sal = M.dossierVide('2025'); sal.revenus.d1.salaires = 50000;
  const ger = M.dossierVide('2025'); ger.revenus.d1.gerant = 50000;
  const mix = M.dossierVide('2025'); mix.revenus.d1.salaires = 30000; mix.revenus.d1.gerant = 20000;
  const a = M.calculer(sal), b = M.calculer(ger), c = M.calculer(mix);
  assert.equal(b.impot.net, a.impot.net);
  assert.equal(c.impot.net, a.impot.net);
  proche(b.rni, 45000, 1, 'RNI après 10 %');
});

test('gérant art. 62 : abattement de 10 % plafonné une seule fois par personne', () => {
  const d = M.dossierVide('2025'); d.revenus.d1.salaires = 100000; d.revenus.d1.gerant = 100000;
  const r = M.calculer(d);
  const P = 14555; // plafond 2025 de l'abattement de 10 %
  proche(r.rni, 200000 - P, 1);
});

test('gérant art. 62 : prélevé par acompte, pas par retenue de la société', () => {
  const d = M.dossierVide('2025'); d.revenus.d1.gerant = 60000;
  const p = M.pas(d), base = M.calculer(d).pasBase.membres.d1;
  assert.equal(base.ras, 0);
  proche(base.independants, 54000, 1, 'acompte sur le net après 10 %');
  assert.ok(p.etapes.some(e => /Acompte d'impôt/.test(e.libelle)));
  assert.ok(!p.etapes.some(e => /Retenue à la source/.test(e.libelle)));
});

// PER des indépendants (6OS) : 10 % du bénéfice + 15 % entre 1 et 8 PASS, minimum 10 % du PASS
test('PER TNS : gérant à 100 000 €, plafond 10 % + 15 % au-delà du PASS', () => {
  const d = M.dossierVide('2025'); d.revenus.d1.gerant = 100000; d.revenus.d1.perTns = 50000;
  const r = M.calculer(d);
  const plaf = 0.1 * 100000 + 0.15 * (100000 - 47100); // 17 935
  proche(r.rni, (100000 - plaf) * 0.9, 1, 'gérant après PER puis 10 %');
  assert.ok(r.alertes.some(a => /6NS/.test(a.texte)), 'excédent signalé');
});

test('PER TNS : minimum de 10 % du PASS, BNC contrôlé', () => {
  const d = M.dossierVide('2025'); d.revenus.d1.bncControle = 20000; d.revenus.d1.perTns = 6000;
  const r = M.calculer(d);
  proche(r.rni, 20000 - 4710, 1);
});

test('PER TNS : ignoré sans gérant ni BNC contrôlé', () => {
  const d = M.dossierVide('2025'); d.revenus.d1.salaires = 30000; d.revenus.d1.perTns = 3000;
  const a = M.calculer(d), b = M.dossierVide('2025'); b.revenus.d1.salaires = 30000;
  assert.equal(a.impot.net, M.calculer(b).impot.net);
  assert.ok(a.alertes.some(x => /6NS/.test(x.texte)));
});

// Sortie de PER en capital
test('PER sortie en capital : versements au barème sans 10 %, gains au PFU, hors prélèvement à la source', () => {
  const d = M.dossierVide('2025'); d.revenus.d1.salaires = 30000; d.revenus.d1.perCapital = 10000; d.capitaux.perProduits = 2000;
  const r = M.calculer(d);
  proche(r.rni, 27000 + 10000, 1);
  proche(r.impot.pfu, 256, 0.5);
  proche(r.ps.lignes.find(l => /PER/.test(l.libelle)).montant, 344, 0.5);
  assert.equal(r.pasBase.horsPas, 10000);
});

// Assurance-vie
test('assurance-vie : abattement imputé sur 2CH d\'abord, puis 2VV à 7,5 %', () => {
  const d = M.dossierVide('2025'); d.capitaux.avAvant2017 = 3000; d.capitaux.assuranceVie = 5000;
  const r = M.calculer(d);
  // 4 600 : 3 000 sur 2CH (barème 0), 1 600 sur 2VV, reste 3 400 à 7,5 %
  proche(r.impot.impositionsForfaitaires, 255, 0.5);
  proche(r.revenus.capitauxBareme, 0, 0.5);
});

test('assurance-vie : 2WW à 12,8 %, 2DH rend un crédit de 7,5 % de l\'abattement', () => {
  const d = M.dossierVide('2025'); d.foyer.situation = 'marie';
  d.revenus.d1.salaires = 60000; d.capitaux.avPl = 4000; d.capitaux.avSup150k = 10000;
  const r = M.calculer(d);
  // abattement couple 9 200 : 4 000 sur 2DH (crédit 300), 5 200 sur 2WW, reste 4 800 × 12,8 % = 614,40
  proche(r.impot.impositionsForfaitaires, 614.4, 0.5);
  assert.ok(r.etapes.some(e => /2DH/.test(e.libelle) && Math.abs(e.valeur + 300) < 0.5));
});

test('assurance-vie : ancienne case à cocher « au-delà de 150 000 € » reprise en 2WW', () => {
  const r = M.calculer({ annee: '2025', capitaux: { assuranceVie: 10000, assuranceVieApres2017Plus150k: true } });
  proche(r.impot.impositionsForfaitaires, (10000 - 4600) * 0.128, 0.5);
});

// Plus-values
test('plus-values : moins-values antérieures imputées avant le PFU', () => {
  const d = M.dossierVide('2025'); d.capitaux.plusValues = 10000; d.capitaux.moinsValues = 4000;
  const r = M.calculer(d);
  proche(r.impot.pfu, 768, 0.5);
  proche(r.ps.lignes.find(l => /Plus-values/.test(l.libelle)).base, 6000, 0.5);
});

test('plus-values : abattement fixe du dirigeant (3VA) plafonné à 500 000 €, gardé dans le RFR', () => {
  const d = M.dossierVide('2025'); d.capitaux.pvDirigeant = 700000; d.capitaux.abattFixeDirigeant = 600000;
  const r = M.calculer(d);
  proche(r.impot.pfu, 200000 * 0.128, 0.5);
  assert.ok(r.rfr >= 700000);
  proche(r.ps.lignes.find(l => /Plus-values/.test(l.libelle)).base, 700000, 0.5);
});

test('plus-values : 3SL ignoré s\'il est cumulé avec 3VA', () => {
  const d = M.dossierVide('2025'); d.capitaux.optionBareme = true;
  d.capitaux.pvDirigeant = 600000; d.capitaux.abattFixeDirigeant = 500000; d.capitaux.abattRenforce = 50000;
  const r = M.calculer(d);
  proche(r.revenus.capitauxBareme, 100000, 0.5);
  assert.ok(r.alertes.some(a => /ne se cumule pas/.test(a.texte)));
});

// Actions gratuites
test('actions gratuites : 50 % jusqu\'à 300 000 €, au-delà imposé comme un salaire', () => {
  const d = M.dossierVide('2025'); d.capitaux.agaGain = 100000; d.revenus.d1.agaSup300k = 20000;
  const r = M.calculer(d);
  proche(r.rni, 50000 + 18000, 1);
  const pl = r.ps.lignes;
  proche(pl.find(l => /jusqu'à 300 000/.test(l.libelle)).montant, 18600, 1); // 18,6 % comme les plus-values
  proche(pl.find(l => /contribution salariale/.test(l.libelle)).montant, 2000, 0.5);
  proche(r.pasBase.horsPas, 68000, 1);
  assert.equal(r.pasBase.membres.d1.ras, 0);
});

// BSPCE
test('BSPCE : 30 %, 19 % et 12,8 % selon la case', () => {
  const d = M.dossierVide('2025'); d.capitaux.bspce30 = 10000; d.capitaux.bspce19 = 10000; d.capitaux.bspce = 10000;
  const r = M.calculer(d);
  proche(r.impot.impositionsForfaitaires, 3000 + 1900 + 1280, 0.5);
  assert.ok(r.rfr >= 30000);
});
