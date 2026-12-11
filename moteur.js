/*
 * Moteur de calcul du simulateur d'impôt sur le revenu (usage personnel, non public).
 * Lit les paramètres de parametres.js, ne contient aucun montant en dur sauf les règles de structure.
 * Ordre de calcul : notice 2041 (fiche de calcul § 9), cours de techniques fiscales patrimoniales.
 * Ce qui est simplifié ou non confirmé produit une alerte « à vérifier » dans le résultat.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./parametres.js'));
  else root.Moteur = root.FISC ? factory(root.FISC) : null;
})(typeof self !== 'undefined' ? self : this, function (F) {
  'use strict';

  /* ------------------------------------------------------------------ */
  /* Outils                                                              */
  /* ------------------------------------------------------------------ */
  const num = v => {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (typeof v === 'boolean') return v ? 1 : 0;
    const x = parseFloat(String(v == null ? '' : v).replace(/[\s  €]/g, '').replace(',', '.'));
    return isFinite(x) ? x : 0;
  };
  const pos = v => Math.max(0, num(v));
  const ent = v => Math.max(0, Math.floor(num(v)));
  const r2 = x => Math.round(x * 100) / 100;
  const somme = a => a.reduce((s, x) => s + x, 0);
  const eur = x => {
    const v = Math.round(x);
    return (v < 0 ? '-' : '') + Math.abs(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' €';
  };
  const pct = x => String(r2(x * 100)).replace('.', ',') + ' %';
  const vrai = v => v === true || v === 'true' || v === 1 || v === '1' || v === 'on';
  const clone = o => JSON.parse(JSON.stringify(o));

  const params = an => F.PARAMS[an] || F.PARAMS['2025'];
  const anValide = an => (F.PARAMS[an] ? String(an) : '2025');
  const nichesAn = an => F.NICHES.filter(n => !n.annees || n.annees.includes(an));
  const plaf = (p, couple) => (p == null ? null : (typeof p === 'object' ? (couple ? p.couple : p.seul) : p));

  function annees() {
    return Object.keys(F.PARAMS).sort().map(id => ({ id, libelle: F.PARAMS[id].libelle, statut: F.PARAMS[id].statut }));
  }

  /* ------------------------------------------------------------------ */
  /* Dossier vide et normalisation                                       */
  /* ------------------------------------------------------------------ */
  const personne = () => ({
    salaires: 0, heuresSup: 0, pensions: 0,
    gerant: 0, // rémunération de gérant majoritaire (art. 62 CGI, 1GB à 1JB), nette de cotisations sociales, avant 10 % ; payée par acompte, pas retenue par la société
    fraisReelsOption: false, fraisReels: 0, apprenti: false, etudiant: false,
    // Activité indépendante, par déclarant (2042-C-PRO, une colonne par personne)
    microBicVente: 0, microBicServices: 0, microBnc: 0, microBncNonPro: 0, bncControle: 0, versementLiberatoire: false,
    bncDeficit: 0, // déficit BNC professionnel de l'année (déclaration contrôlée), imputé sur le revenu global
    perTns: 0, // versements PER déduits du bénéfice des indépendants (gérant art. 62 ou BNC contrôlé), cases 6OS, 6OT, 6OU
    perCapital: 0, // sortie de PER en capital, part des versements déduits (1AI à 1DI), au barème sans abattement de 10 %
    agaSup300k: 0 // gain d'acquisition d'actions gratuites au-delà de 300 000 € (1TT, 1UT), imposé comme un salaire
  });
  // Anciennes sauvegardes : micro-entreprise au niveau du foyer, rattachée au déclarant 1
  const MICRO_ANCIENS = ['microBicVente', 'microBicServices', 'microBnc', 'versementLiberatoire'];

  function dossierVide(an) {
    an = anValide(an);
    const niches = {};
    nichesAn(an).forEach(n => { niches[n.id] = 0; });
    return {
      annee: an,
      foyer: {
        situation: 'celibataire', parentIsole: false, caseL: false,
        zone: 'metropole', // domicile fiscal au 31/12 : metropole, gmr (Guadeloupe, Martinique, La Réunion), guyaneMayotte
        invalide1: false, invalide2: false, ancienCombattant1: false, ancienCombattant2: false, age65_1: false, age65_2: false,
        enfants: 0, enfantsAlternes: 0, enfantsInvalides: 0, enfantsAlternesInvalides: 0, invalidesACharge: 0,
        rattachesMaries: 0, enfantsMajeursRattachables: 0,
        enfantsMoins6: 0, enfantsCollege: 0, enfantsLycee: 0, enfantsSup: 0
      },
      revenus: {
        d1: personne(), d2: personne(), pac: personne(), pac2: personne(), pac3: personne(),
        meubleClasse: 0, meubleNonClasse: 0,
        meubleRegime: 'micro',
        lmnpReel: { recettes: 0, charges: 0, amortissements: 0, deficitsAnterieurs: 0 },
        exceptionnels: 0, // revenus exceptionnels nets, imposés selon le système du quotient (art. 163-0 A CGI)
        deficitsBncNonProAnterieurs: 0
      },
      foncier: { regime: 'micro', recettes: 0, charges: 0, interets: 0, deficitsAnterieurs: 0, renovationEnergetique: false },
      charges: { plafondPer1: null, plafondPer2: null, perReport1: false, perReport2: false, deficitsGlobauxAnterieurs: 0, emploiDomicile1reAnnee: false, emploiDomicileInvalidite: false, perMutualisation: false },
      capitaux: {
        dividendes: 0, interets: 0, acompte2CK: 0, csgDeductible: 0, optionBareme: false,
        plusValues: 0, // 3VG, plus-values de cession de titres avant abattement
        abattementDureeDetention: 0, // 3SG, titres acquis avant 2018, seulement avec l'option barème
        moinsValues: 0, // moins-values des 10 années précédentes encore à imputer
        pvDirigeant: 0, // 3UA, plus-value d'un dirigeant de PME partant à la retraite
        abattRenforce: 0, // 3SL, abattement renforcé (PME de moins de 10 ans), seulement avec l'option barème
        abattFixeDirigeant: 0, // 3VA, abattement fixe de 500 000 €
        pea: 0, // 3VT, gain d'un PEA clôturé ou retiré avant 5 ans
        crypto: 0, // 3AN
        cryptoBareme: false, // 3CN, option pour le barème des crypto-actifs
        assuranceVie: 0, // 2VV, produits des primes depuis 2017, contrat de 8 ans et plus, encours de 150 000 € au plus
        avSup150k: 0, // 2WW, même chose, part au-delà de 150 000 € d'encours
        avAvant2017: 0, // 2CH, produits des primes avant 2017, contrat de 8 ans et plus
        avPl: 0, // 2DH, produits déjà soumis au prélèvement libératoire de 7,5 %
        avMoins8Pl: 0, // 2XX, contrat de moins de 8 ans, primes avant 2017 avec prélèvement libératoire
        avMoins8Avant2017: 0, // 2YY, contrat de moins de 8 ans, primes avant 2017 sans prélèvement libératoire
        avMoins8: 0, // 2ZZ, contrat de moins de 8 ans, primes depuis 2017
        perProduits: 0, // 2TZ, part des gains d'une sortie de PER en capital
        agaGain: 0, // gain d'acquisition d'actions gratuites jusqu'à 300 000 € avant abattement de 50 % (1TZ et 1WZ)
        bspce19: 0, // 3SJ, BSPCE souscrits avant 2018 ou salarié depuis moins de 3 ans
        bspce: 0, // 3TJ, BSPCE attribués depuis 2018, salarié depuis 3 ans ou plus
        bspce30: 0, // 3SK, BSPCE, bénéficiaire en activité depuis moins de 3 ans
        bspceExercice: 0 // 3PC, gain d'exercice des BSPCE attribués depuis 2025, toujours à 12,8 %
      },
      // Plus-value immobilière : impôt payé chez le notaire, à part de la déclaration
      pvImmo: { prixCession: 0, fraisCession: 0, prixAcquisition: 0, fraisAcquisition: null, travaux: 0, forfaitTravaux: false, annees: 0, residencePrincipale: false },
      // Prélèvement à la source déjà payé dans l'année et avance de janvier reçue
      pas: { preleve: 0, avanceRecue: 0 },
      // Comparaison « enfant majeur rattaché ou seul »
      rattachement: { pension: 0, heberge: false, superieur: true },
      niches
    };
  }

  function normaliser(src) {
    src = src && typeof src === 'object' ? src : {};
    const base = dossierVide(anValide(src.annee));
    (function remplir(b, s) {
      if (!s || typeof s !== 'object') return;
      for (const k of Object.keys(b)) {
        if (!(k in s) || k === 'niches') continue;
        const bv = b[k], sv = s[k];
        if (bv && typeof bv === 'object') remplir(bv, sv);
        else if (typeof bv === 'boolean') b[k] = vrai(sv);
        else if (typeof bv === 'number') b[k] = num(sv);
        else if (bv === null) b[k] = (sv === null || sv === undefined || sv === '') ? null : num(sv);
        else if (typeof bv === 'string') b[k] = sv == null ? bv : String(sv);
      }
    })(base, src);
    if (src.niches && typeof src.niches === 'object') {
      for (const k of Object.keys(src.niches)) base.niches[k] = pos(src.niches[k]);
    }
    const sr = src.revenus;
    if (sr && typeof sr === 'object') {
      const d1 = base.revenus.d1;
      for (const k of MICRO_ANCIENS) {
        if (!(k in sr)) continue;
        const v = k === 'versementLiberatoire' ? vrai(sr[k]) : pos(num(sr[k]));
        if (v && !d1[k]) d1[k] = v;
      }
    }
    // Ancienne case à cocher « assurance-vie au-delà de 150 000 € » : le montant passe en 2WW
    if (src.capitaux && vrai(src.capitaux.assuranceVieApres2017Plus150k) && !base.capitaux.avSup150k) {
      base.capitaux.avSup150k = base.capitaux.assuranceVie; base.capitaux.assuranceVie = 0;
    }
    return base;
  }

  /* ------------------------------------------------------------------ */
  /* Barème, parts, quotient familial                                    */
  /* ------------------------------------------------------------------ */
  function bareme(revenu, parts, B) {
    if (revenu <= 0 || parts <= 0) return 0;
    const q = revenu / parts;
    let t = 0;
    for (const tr of B) if (q > tr.de) t += (Math.min(q, tr.a == null ? Infinity : tr.a) - tr.de) * tr.taux;
    return t * parts;
  }
  function tauxMarginal(q, B) {
    let r = 0;
    for (const tr of B) if (q > tr.de) r = tr.taux;
    return r;
  }

  // Notice 2041 § 1.2 et 1.3
  function calcParts(f, couple) {
    const sit = f.situation, veuf = sit === 'veuf';
    const Fn = ent(f.enfants), Hn = ent(f.enfantsAlternes);
    const Gn = Math.min(ent(f.enfantsInvalides), Fn), In = Math.min(ent(f.enfantsAlternesInvalides), Hn);
    const Rn = ent(f.invalidesACharge);
    const pleins = Fn + Rn, aCharge = pleins + Hn > 0;
    const base = couple ? 2 : (veuf && aCharge ? 2 : 1);
    let pac = 0;
    for (let k = 1; k <= pleins; k++) pac += k <= 2 ? 0.5 : 1;
    pac += 0.5 * (Gn + Rn);
    for (let k = 1; k <= Hn; k++) pac += (pleins + k) <= 2 ? 0.25 : 0.5;
    pac += 0.25 * In;
    let maj = 0, T = false, L = false, demiInvalidite = 0;
    const motifs = [];
    if (!couple) {
      const parentIsole = vrai(f.parentIsole) && (sit === 'celibataire' || sit === 'divorce');
      if (parentIsole && Fn > 0) { maj += 0.5; T = true; motifs.push('parent isolé (T) + 0,5'); }
      else if (parentIsole && Hn > 0) { maj += 0.25; T = true; motifs.push('parent isolé (T), enfants en alternance + 0,25'); }
      const PW = vrai(f.invalide1) || vrai(f.ancienCombattant1);
      if (!aCharge) {
        if (PW) { maj += 0.5; demiInvalidite = 1; motifs.push('invalidité ou ancien combattant + 0,5'); }
        else if (vrai(f.caseL)) { maj += 0.5; L = true; motifs.push('case L + 0,5'); }
      } else if (PW) { maj += 0.5; demiInvalidite = 1; motifs.push('invalidité ou ancien combattant + 0,5'); }
    } else {
      if (vrai(f.invalide1) || vrai(f.ancienCombattant1)) { maj += 0.5; demiInvalidite++; motifs.push('déclarant 1 invalide ou ancien combattant + 0,5'); }
      if (vrai(f.invalide2) || vrai(f.ancienCombattant2)) { maj += 0.5; demiInvalidite++; motifs.push('déclarant 2 invalide ou ancien combattant + 0,5'); }
    }
    return {
      base, personnesACharge: pac, majorations: maj, total: base + pac + maj,
      reference: couple ? 2 : 1, couple, veufAvecCharge: veuf && aCharge, T, L,
      demiInvalidite, Gn, In, Rn, Fn, Hn, motifs
    };
  }

  // Notice 2041 § 9.9 : plafonnement des effets du quotient familial
  function quotient(rni, parts, P) {
    const B_ = P.bareme, q = P.qf;
    const I = bareme(rni, parts.total, B_);
    const A = bareme(rni, parts.reference, B_);
    const extra = Math.max(0, (parts.total - parts.reference) * 2); // demi-parts au-delà de la référence
    let B;
    if (parts.couple) B = q.demiPart * extra;
    else if (parts.T) B = q.parentIsole * Math.min(extra, 2) / 2 + q.demiPart * Math.max(0, extra - 2);
    else if (parts.L) B = q.caseL * extra;
    else B = q.demiPart * extra;
    const C = A - B;
    let brut = I, plafonne = false, D = 0, E = 0, H = 0;
    if (C > I) {
      plafonne = true;
      D = parts.veufAvecCharge ? q.veuf : 0;
      E = q.invalidite * (parts.demiInvalidite + parts.Gn + parts.Rn + parts.In * 0.5);
      H = Math.min(D + E, C - I);
      brut = C - H;
    }
    const qUtilise = plafonne ? rni / parts.reference : rni / parts.total;
    return {
      I, A, B, C, D, E, H, brut, plafonne,
      avantageQF: Math.max(0, A - brut), plafonnementQF: Math.max(0, brut - I),
      tmi: tauxMarginal(qUtilise, B_)
    };
  }

  /* ------------------------------------------------------------------ */
  /* Plus-value immobilière (hors résidence principale)                  */
  /* Impôt payé chez le notaire, à part de la déclaration de revenus.    */
  /* ------------------------------------------------------------------ */
  function plusValueImmo(src, an) {
    const x = src || {}, P = params(anValide(an)), V = P.pvImmo;
    const prix = pos(x.prixCession), acq = pos(x.prixAcquisition);
    if (!V || (!prix && !acq)) return null;
    const etapes = [], alertes = [];
    const et = (libelle, valeur, formule) => etapes.push({ libelle, valeur, formule: formule || '' });
    const al = (niveau, texte) => alertes.push({ niveau, texte });
    const n = ent(x.annees);
    const vide = motif => ({ exoneree: true, motif, pvBrute: 0, baseIR: 0, basePS: 0, ir: 0, ps: 0, surtaxe: 0, total: 0, annees: n, abattIR: 0, abattPS: 0, etapes, alertes });
    if (vrai(x.residencePrincipale)) return vide('Résidence principale : plus-value exonérée (art. 150 U, II, 1° CGI).');
    if (prix <= V.seuilExoneration) return vide(`Prix de cession inférieur ou égal à ${eur(V.seuilExoneration)} : plus-value exonérée.`);
    const prixNet = prix - pos(x.fraisCession);
    const fa = x.fraisAcquisition == null ? acq * V.forfaitAcquisition : pos(x.fraisAcquisition);
    const tr = vrai(x.forfaitTravaux) && n > V.forfaitTravauxAnsMin ? acq * V.forfaitTravaux : pos(x.travaux);
    const prixRevient = acq + fa + tr;
    et('Prix de cession net', r2(prixNet), 'prix - frais de cession');
    et('Prix de revient', r2(prixRevient), `prix d'achat + frais d'acquisition ${x.fraisAcquisition == null ? '(forfait ' + pct(V.forfaitAcquisition) + ')' : '(réels)'} + travaux ${vrai(x.forfaitTravaux) && n > V.forfaitTravauxAnsMin ? '(forfait ' + pct(V.forfaitTravaux) + ')' : '(réels)'}`);
    if (vrai(x.forfaitTravaux) && n <= V.forfaitTravauxAnsMin) al('info', `Forfait travaux de ${pct(V.forfaitTravaux)} : seulement après plus de ${V.forfaitTravauxAnsMin} ans de détention, montant réel retenu.`);
    const pvBrute = prixNet - prixRevient;
    et('Plus-value brute', r2(pvBrute), 'prix de cession net - prix de revient');
    if (pvBrute <= 0) return Object.assign(vide('Moins-value : pas d\'impôt (une moins-value immobilière ne s\'impute sur rien).'), { pvBrute: r2(pvBrute), exoneree: false });
    const taux = grille => { let t = 0; for (const g of grille) for (let a = g.de; a <= g.a; a++) if (n >= a) t += g.taux; return Math.min(1, t); };
    const abattIR = taux(V.abattIR), abattPS = taux(V.abattPS);
    const baseIR = Math.round(pvBrute * (1 - abattIR)), basePS = Math.round(pvBrute * (1 - abattPS));
    et('Abattement pour durée de détention, impôt', r2(pvBrute * abattIR), `${pct(abattIR)} après ${n} an(s)`);
    et('Abattement pour durée de détention, prélèvements sociaux', r2(pvBrute * abattPS), `${pct(abattPS)} après ${n} an(s)`);
    const ir = baseIR * V.tauxIR, ps = basePS * V.tauxPS;
    // Surtaxe sur les plus-values élevées (art. 1609 nonies G CGI), hors terrains à bâtir
    let surtaxe = 0;
    if (baseIR > V.surtaxe.seuil) {
      for (const t of V.surtaxe.tranches) {
        if (baseIR > t.de && (t.a == null || baseIR <= t.a)) { surtaxe = t.taux * baseIR - (t.lissage ? t.lissage.coef * (t.lissage.borne - baseIR) : 0); break; }
      }
      surtaxe = Math.max(0, surtaxe);
    }
    et('Impôt sur la plus-value', r2(ir), `${pct(V.tauxIR)} × ${eur(baseIR)}`);
    et('Prélèvements sociaux sur la plus-value', r2(ps), `${pct(V.tauxPS)} × ${eur(basePS)}`);
    if (surtaxe) et('Surtaxe sur les plus-values élevées', r2(surtaxe), `plus-value imposable au-delà de ${eur(V.surtaxe.seuil)}`);
    const total = Math.round(ir + ps + surtaxe);
    et('Total payé chez le notaire', total, '');
    if (n >= V.exoIRAns && n < V.exoPSAns) al('info', `Exonération d'impôt après ${V.exoIRAns} ans, mais prélèvements sociaux dus jusqu'à ${V.exoPSAns} ans de détention.`);
    al('info', 'Payé par le notaire sur le prix de vente, pas sur l\'avis d\'impôt. La plus-value imposable entre dans le revenu fiscal de référence (case 3VZ).');
    al('info', 'Première vente d\'un logement autre que la résidence principale : exonération possible (une seule fois, sur demande dans l\'acte de vente) si le prix sert à acheter ou construire ta résidence principale dans les 2 ans et que tu n\'as pas été propriétaire de ta résidence principale dans les 4 ans avant la vente (service-public F10864). Non simulée ici.');
    if (V.aVerifier) al('attention', V.aVerifier);
    return { exoneree: false, motif: '', pvBrute: r2(pvBrute), abattIR, abattPS, baseIR, basePS, ir: r2(ir), ps: r2(ps), surtaxe: r2(surtaxe), total, annees: n, etapes, alertes };
  }

  /* ------------------------------------------------------------------ */
  /* Calcul principal                                                    */
  /* ------------------------------------------------------------------ */
  function calculer(dIn) {
    const d = normaliser(dIn), an = d.annee, P = params(an), f = d.foyer;
    const couple = f.situation === 'marie' || f.situation === 'pacse';
    const NA = nichesAn(an);
    const alertes = [], etapes = [], detail = [];
    const al = (niveau, texte) => { if (!alertes.some(a => a.texte === texte)) alertes.push({ niveau, texte }); };
    const et = (libelle, valeur, formule) => etapes.push({ libelle, valeur, formule: formule || '' });
    const niv = id => pos(d.niches[id]);
    const R = d.revenus;

    /* ---------- 1. Traitements, salaires, pensions ---------- */
    // Personnes à charge : une colonne par personne pour les salaires et pensions (1CJ, 1DJ, 1EJ), une seule pour l'activité indépendante (2042-C-PRO)
    const PACS = ['pac', 'pac2', 'pac3'];
    const membres = (couple ? ['d1', 'd2'] : ['d1']).concat(PACS);
    const membresInd = couple ? ['d1', 'd2', 'pac'] : ['d1', 'pac'];
    const nomM = { d1: 'déclarant 1', d2: 'déclarant 2', pac: 'personne à charge 1', pac2: 'personne à charge 2', pac3: 'personne à charge 3' };
    const IND = ['microBicVente', 'microBicServices', 'microBnc', 'microBncNonPro', 'bncControle'];
    if (!couple && (pos(R.d2.salaires) || pos(R.d2.gerant) || pos(R.d2.pensions) || pos(R.d2.perTns) || pos(R.d2.perCapital) || pos(R.d2.agaSup300k) || IND.some(c => pos(R.d2[c])))) al('info', 'Revenus du déclarant 2 ignorés : la situation de famille n\'est pas « marié » ou « pacsé ».');
    let salNetTotal = 0, hsExo = 0, baseSyndicats = 0;
    const actPer = { d1: 0, d2: 0 };
    // Bases du prélèvement à la source, par membre : salaires avant abattement de 10 % (et nets après), pensions
    const pasM = Object.fromEntries(['d1', 'd2'].concat(PACS).map(k => [k, { sal: 0, salNet: 0, pens: 0, pensNet: 0, ind: 0, gerNet: 0 }]));
    // PER des indépendants (6OS à 6OU) : déduit du bénéfice, gérant d'abord, puis BNC en déclaration contrôlée
    let horsPas = 0; // revenus imposés sans prélèvement à la source (sortie de PER en capital, actions gratuites)
    const perTnsDed = {};
    for (const k of membresInd) {
      const x = R[k], v = pos(x.perTns), g = pos(x.gerant), bc = pos(x.bncControle), base = g + bc;
      perTnsDed[k] = { ger: 0, bnc: 0 };
      if (!v) continue;
      const codeT = { d1: '6OS', d2: '6OT', pac: '6OU' }[k];
      if (base <= 0) { al('attention', `PER des indépendants du ${nomM[k]} ignoré : il se déduit d'une rémunération de gérant ou d'un bénéfice BNC en déclaration contrôlée. En micro-entreprise, les versements PER se déduisent du revenu global (6NS).`); continue; }
      const b = Math.min(base, 8 * P.pass);
      const plaf = Math.max(0.1 * P.pass, 0.1 * b + 0.15 * Math.max(0, b - P.pass));
      const ded = Math.min(v, plaf, base);
      perTnsDed[k].ger = Math.min(ded, g); perTnsDed[k].bnc = ded - perTnsDed[k].ger;
      et(`PER des indépendants déduit, ${nomM[k]} (${codeT})`, r2(ded), `plafond ${eur(plaf)} : 10 % du bénéfice + 15 % entre 1 et 8 PASS (${eur(P.pass)}), au moins ${eur(0.1 * P.pass)}`);
      if (v > ded) al('info', `PER des indépendants du ${nomM[k]} : ${eur(v - ded)} au-delà du plafond. Sur la vraie déclaration, cet excédent se déduit du revenu global dans le plafond épargne retraite (6NS), à saisir dans les niches.`);
      al('info', 'PER des indépendants : le montant déduit en 6OS, 6OT ou 6OU réduit le plafond épargne retraite de l\'année suivante.');
    }
    for (const k of membres) {
      const x = R[k];
      const hs = pos(x.heuresSup), hsEx = Math.min(hs, P.exon.heuresSup);
      hsExo += hsEx;
      if (hs > hsEx) al('info', `Heures sup du ${nomM[k]} : ${eur(hs - hsEx)} au-delà de ${eur(P.exon.heuresSup)} ajoutés aux salaires imposables.`);
      const ger = Math.max(0, pos(x.gerant) - (perTnsDed[k] ? perTnsDed[k].ger : 0));
      const salSeul = pos(x.salaires) + (hs - hsEx);
      // Actions gratuites au-delà de 300 000 € : imposées comme un salaire, sans retenue à la source (déclarants seulement)
      const agaS = (k === 'd1' || k === 'd2') ? pos(x.agaSup300k) : 0;
      // Art. 62 : même catégorie que les salaires, un seul abattement de 10 % (ou frais réels) par personne (BOI-RSA-GER-20)
      const sal = salSeul + ger + agaS;
      let exon = 0;
      if (x.apprenti) exon += Math.min(salSeul, P.exon.apprenti);
      if (x.etudiant) exon += Math.min(salSeul - exon, P.exon.etudiant);
      const salImp = sal - exon;
      let abat = 0;
      if (x.fraisReelsOption) {
        abat = Math.min(salImp, pos(x.fraisReels));
        if (pos(x.fraisReels) > salImp && salImp > 0) al('attention', `Frais réels du ${nomM[k]} supérieurs au salaire : le simulateur les limite au salaire (déficit non géré).`);
      } else if (salImp > 0) {
        abat = Math.min(salImp, Math.min(P.salaires.max, Math.max(P.salaires.min, salImp * P.salaires.taux)));
      }
      const net = salImp - abat;
      if (sal > 0) {
        const parts = [];
        if (salSeul > 0) parts.push('salaires');
        if (ger > 0) parts.push(salSeul > 0 || agaS > 0 ? 'rémunération de gérant' : 'rémunération de gérant (art. 62)');
        if (agaS > 0) parts.push('actions gratuites au-delà de 300 000 €');
        const lib = parts.join(', ').replace(/, ([^,]*)$/, ' et $1');
        detail.push({ libelle: lib.charAt(0).toUpperCase() + lib.slice(1) + ', ' + nomM[k], brut: r2(sal), abattement: r2(exon + abat), net: r2(net) });
      }
      if (exon > 0) et(`Salaire exonéré, ${nomM[k]}`, r2(exon), (x.apprenti ? `apprenti jusqu'à ${eur(P.exon.apprenti)}` : '') + (x.apprenti && x.etudiant ? ', ' : '') + (x.etudiant ? `job étudiant jusqu'à ${eur(P.exon.etudiant)}` : ''));
      salNetTotal += net;
      // Prélèvement à la source : salaires en retenue (avant 10 %), gérant en acompte (net après sa part de l'abattement, BOI-IR-PAS-20-10-20-40)
      const gerNet = salImp > 0 ? net * ger / salImp : 0;
      const agaNet = salImp > 0 ? net * agaS / salImp : 0;
      pasM[k].sal += salImp - ger - agaS; pasM[k].salNet += net - gerNet - agaNet; pasM[k].gerNet += gerNet;
      horsPas += agaNet;
      if (k === 'd1' || k === 'd2') actPer[k] += net;
      if (!x.fraisReelsOption) baseSyndicats += salSeul;
      baseSyndicats += pos(x.pensions);
    }
    // Pensions : 10 % par pensionné (minimum), plafond par foyer
    const pens = membres.map(k => ({ k, p: pos(R[k].pensions) })).filter(x => x.p > 0);
    pens.forEach(x => { x.ab = Math.min(x.p, Math.max(P.pensions.min, x.p * P.pensions.taux)); });
    const abPensTot = somme(pens.map(x => x.ab));
    const coefPens = abPensTot > P.pensions.max ? P.pensions.max / abPensTot : 1;
    let pensNetTotal = 0;
    pens.forEach(x => {
      const ab = x.ab * coefPens, net = x.p - ab;
      pensNetTotal += net;
      pasM[x.k].pens += x.p; pasM[x.k].pensNet += net;
      detail.push({ libelle: 'Pensions et retraites, ' + nomM[x.k], brut: r2(x.p), abattement: r2(ab), net: r2(net) });
    });
    // Sortie de PER en capital, part des versements déduits : barème, sans abattement de 10 %, sans prélèvements sociaux, hors prélèvement à la source
    let perCapTotal = 0;
    for (const k of membres) {
      const v = pos(R[k].perCapital);
      if (!v) continue;
      perCapTotal += v; horsPas += v;
      detail.push({ libelle: 'Sortie de PER en capital (versements déduits), ' + nomM[k], brut: r2(v), abattement: 0, net: r2(v) });
    }
    if (perCapTotal > 0) al('info', 'Sortie de PER en capital : seule la part des versements qui ont été déduits est imposable (1AI à 1DI). Pour un montant important, le système du quotient peut alléger l\'impôt : à saisir alors dans « Revenus exceptionnels ».');
    if (coefPens < 1) al('info', `Abattement de 10 % sur les pensions plafonné à ${eur(P.pensions.max)} pour le foyer.`);
    if (P.pensions.maxSiPlf && Math.min(abPensTot, P.pensions.max) > P.pensions.maxSiPlf) {
      al('attention', `Projet de loi : si l'article sur les pensions est adopté, l'abattement de 10 % serait plafonné à ${eur(P.pensions.maxSiPlf)} au lieu de ${eur(P.pensions.max)}, soit ${eur(Math.min(abPensTot, P.pensions.max) - P.pensions.maxSiPlf)} de revenu imposable en plus.`);
    }

    /* ---------- 2. Activité indépendante (par déclarant) et meublés ---------- */
    const Mi = P.micro;
    const microDefs = [
      // champ, abattement, libellé, professionnel
      ['microBicVente', 'vente', 'Micro-BIC, ventes', true],
      ['microBicServices', 'services', 'Micro-BIC, prestations de services', true],
      ['microBnc', 'bnc', 'Micro-BNC', true],
      ['microBncNonPro', 'bnc', 'BNC non professionnels (micro)', false]
    ];
    let microBareme = 0, vlNet = 0, vlImpot = 0, meubleNet = 0, bncNonProNet = 0;
    const indPro = { d1: 0, d2: 0, pac: 0 }, indVl = { d1: 0, d2: 0, pac: 0 };
    const microLigne = (lib, ca, t, vl) => {
      const ab = Math.min(ca, Math.max(Mi.min, ca * Mi[t]));
      const net = ca - ab;
      if (ca > Mi.seuils[t]) al('attention', `${lib} : ${eur(ca)} dépasse le seuil du régime micro (${eur(Mi.seuils[t])}). Le régime réel s'applique si le seuil est dépassé deux années de suite.`);
      if (vl) {
        vlNet += net; vlImpot += ca * Mi.vl[t];
        detail.push({ libelle: lib + ' (versement libératoire, hors barème)', brut: r2(ca), abattement: r2(ab), net: r2(net) });
      } else {
        microBareme += net;
        detail.push({ libelle: lib + ' (abattement ' + pct(Mi[t]) + ')', brut: r2(ca), abattement: r2(ab), net: r2(net) });
      }
      return net;
    };
    for (const k of membresInd) {
      const x = R[k];
      for (const [c, t, lib, pro] of microDefs) {
        const ca = pos(x[c]);
        if (!ca) continue;
        const vl = pro && x.versementLiberatoire && Mi.vl[t] != null;
        const net = microLigne(`${lib}, ${nomM[k]}`, ca, t, vl);
        if (pro) indPro[k] += net; else bncNonProNet += net;
        if (vl) indVl[k] += net;
      }
      const bcBrut = pos(x.bncControle), bcPer = perTnsDed[k] ? perTnsDed[k].bnc : 0, bc = bcBrut - bcPer;
      if (bcBrut) {
        microBareme += bc; indPro[k] += bc;
        detail.push({ libelle: `BNC, déclaration contrôlée${bcPer ? ', après PER' : ''}, ${nomM[k]}`, brut: r2(bcBrut), abattement: r2(bcPer), net: r2(bc) });
      }
      if (x.versementLiberatoire && !['microBicVente', 'microBicServices', 'microBnc'].some(c => pos(x[c]))) al('info', `Versement libératoire coché pour le ${nomM[k]} sans chiffre d'affaires micro : sans effet.`);
    }
    const LR = R.lmnpReel, PL = P.lmnp || {};
    let lmnp = null;
    if (R.meubleRegime === 'reel') {
      const rec = pos(LR.recettes), ch = pos(LR.charges), am = pos(LR.amortissements), dAnt = pos(LR.deficitsAnterieurs);
      if (rec || ch || am || dAnt) {
        const avant = rec - ch;
        const amUtil = avant > 0 ? Math.min(am, avant) : 0;
        const res = Math.max(0, avant - amUtil);
        const defImp = Math.min(res, dAnt);
        const net = res - defImp;
        lmnp = {
          recettes: r2(rec), charges: r2(ch), amortissementsUtilises: r2(amUtil), amortissementsReportes: r2(am - amUtil),
          deficitAnnee: r2(Math.max(0, -avant)), deficitsImputes: r2(defImp), deficitsReportables: r2(dAnt - defImp + Math.max(0, -avant)), net: r2(net)
        };
        meubleNet += net; microBareme += net;
        detail.push({ libelle: 'Location meublée non professionnelle, régime réel', brut: r2(rec), abattement: r2(rec - net), net: r2(net) });
        if (amUtil) et('LMNP : amortissements déduits', r2(amUtil), `dans la limite du résultat avant amortissement (${eur(avant)})`);
        if (am > amUtil) al('info', `LMNP au réel : ${eur(am - amUtil)} d'amortissements non déduits cette année, reportables sans limite de durée sur les bénéfices meublés futurs (art. 39 C CGI).`);
        if (defImp) et('LMNP : déficits antérieurs imputés', r2(defImp), 'sur le bénéfice meublé de l\'année seulement');
        if (avant < 0) al('attention', `LMNP au réel : déficit de ${eur(-avant)}, imputable seulement sur les revenus de location meublée non professionnelle des ${PL.reportAns || 10} années suivantes, jamais sur le revenu global.`);
        al('info', `LMNP au réel : depuis la loi de finances 2025, les amortissements déduits sont réintégrés dans la plus-value lors de la vente du bien. Le gain d'impôt d'aujourd'hui se paie en partie à la revente.`);
        al('info', 'LMNP au réel : déclaration 2031 et liasse fiscale à faire chaque année (souvent par un expert-comptable), report du résultat sur la 2042-C-PRO.');
      }
      if (pos(R.meubleClasse) || pos(R.meubleNonClasse)) al('info', 'Régime réel choisi pour les meublés : les loyers saisis au micro-BIC sont ignorés.');
    } else {
      for (const [c, t, lib] of [['meubleClasse', 'meubleClasse', 'Meublé longue durée ou tourisme classé'], ['meubleNonClasse', 'meubleNonClasse', 'Meublé de tourisme non classé']]) {
        const ca = pos(R[c]);
        if (ca) meubleNet += microLigne(lib, ca, t, false);
      }
    }
    // Déficit BNC professionnel de l'année : imputé sur le revenu global (art. 156, I CGI)
    let defBncPro = 0;
    for (const k of membresInd) {
      const dv = pos(R[k].bncDeficit);
      if (!dv) continue;
      defBncPro += dv; indPro[k] -= dv;
      detail.push({ libelle: `Déficit BNC professionnel, ${nomM[k]}`, brut: 0, abattement: r2(dv), net: r2(-dv) });
    }
    if (defBncPro) et('Déficits BNC professionnels de l\'année', r2(-defBncPro), 'imputés sur le revenu global');
    // Déficits BNC non professionnels des 6 années précédentes : seulement sur les BNC non professionnels
    const dBncNP = pos(R.deficitsBncNonProAnterieurs);
    if (dBncNP) {
      const imp = Math.min(dBncNP, bncNonProNet);
      bncNonProNet -= imp; microBareme -= imp;
      if (imp) et('Déficits BNC non professionnels antérieurs imputés', r2(-imp), 'sur les BNC non professionnels de l\'année');
      al('info', `Déficits BNC non professionnels : imputables seulement sur des BNC non professionnels, pendant 6 ans. ${dBncNP > imp ? eur(dBncNP - imp) + ' restent reportables.' : ''}`.trim());
    }
    actPer.d1 += indPro.d1; actPer.d2 += indPro.d2;
    if (indPro.d1 + indPro.d2 + indPro.pac > 0) al('info', 'Micro-BIC, micro-BNC et BNC professionnels : soumis aux cotisations URSSAF, pas aux prélèvements sociaux. Comptés dans les revenus d\'activité de chaque déclarant pour son plafond PER.');
    if (bncNonProNet > 0) al('attention', `BNC non professionnels : prélèvements sociaux de ${pct(P.ps.bncNonPro)} sur le bénéfice après abattement (${eur(bncNonProNet)}), taux à vérifier. Ils ne comptent pas dans le plafond PER.`);
    if (vlNet > 0) {
      al('info', `Versement libératoire : ${eur(vlImpot)} déjà payés chaque mois avec les cotisations URSSAF, à déduire de l'impôt sur l'avis. Les revenus correspondants restent comptés pour le taux effectif et le revenu fiscal de référence.`);
      al('attention', an === '2025'
        ? 'Versement libératoire : possible seulement si le revenu fiscal de référence 2023 ne dépasse pas 28 797 € par part (notice 2041).'
        : 'Versement libératoire : condition de revenu fiscal de référence 2024 (environ 29 315 € par part), à vérifier.');
    }

    /* ---------- 3. Revenus fonciers ---------- */
    const fo = d.foncier, rec = pos(fo.recettes);
    let foncierNet = 0, deficitFoncierGlobal = 0, reportFoncier = 0, casesFoncier = null;
    if (fo.regime === 'reel' && (rec > 0 || pos(fo.charges) > 0 || pos(fo.interets) > 0)) {
      const ch = pos(fo.charges), it = pos(fo.interets), res = rec - ch - it;
      if (res >= 0) {
        const imp4BD = Math.min(res, pos(fo.deficitsAnterieurs));
        foncierNet = res - imp4BD;
        detail.push({ libelle: 'Revenus fonciers, régime réel', brut: r2(rec), abattement: r2(ch + it + imp4BD), net: r2(foncierNet) });
        if (imp4BD > 0) et('Déficits fonciers antérieurs imputés (4BD)', r2(imp4BD), 'sur le revenu foncier positif seulement');
        casesFoncier = { '4BA': Math.round(res), '4BB': 0, '4BC': 0, '4BD': Math.round(pos(fo.deficitsAnterieurs)) };
      } else {
        const plafondDef = fo.renovationEnergetique ? P.foncier.deficitMaxRenov : P.foncier.deficitMax;
        const defInterets = Math.max(0, it - rec);
        const defAutres = rec >= it ? ch - (rec - it) : ch;
        deficitFoncierGlobal = Math.min(defAutres, plafondDef);
        reportFoncier = defInterets + (defAutres - deficitFoncierGlobal) + pos(fo.deficitsAnterieurs);
        detail.push({ libelle: 'Revenus fonciers, déficit imputé sur le revenu global', brut: r2(rec), abattement: r2(rec + deficitFoncierGlobal), net: r2(-deficitFoncierGlobal) });
        et('Déficit foncier imputé sur le revenu global (4BC)', r2(deficitFoncierGlobal), `charges hors intérêts, limite ${eur(plafondDef)}`);
        casesFoncier = { '4BA': 0, '4BB': Math.round(defInterets + (defAutres - deficitFoncierGlobal)), '4BC': Math.round(deficitFoncierGlobal), '4BD': Math.round(pos(fo.deficitsAnterieurs)) };
        al('attention', `Déficit foncier : ${eur(deficitFoncierGlobal)} imputés sur le revenu global, à condition de laisser le bien en location jusqu'au 31/12 de la 3e année suivante. ${reportFoncier > 0 ? eur(reportFoncier) + ' reportables sur les revenus fonciers des 10 années suivantes (intérêts d\'emprunt et part au-delà de la limite).' : ''}`.trim());
        if (fo.renovationEnergetique) al('attention', 'Limite de 21 400 € : réservée aux travaux de rénovation énergétique qui sortent le logement des classes E, F ou G, payés jusqu\'au 31/12/2025. Prolongation pour 2026 à vérifier.');
      }
    } else if (rec > 0) {
      const ab = rec * P.foncier.microAbattement, net = rec - ab;
      const imp4BD = Math.min(net, pos(fo.deficitsAnterieurs));
      foncierNet = net - imp4BD;
      detail.push({ libelle: 'Revenus fonciers, micro-foncier (abattement 30 %)', brut: r2(rec), abattement: r2(ab + imp4BD), net: r2(foncierNet) });
      casesFoncier = { '4BE': Math.round(rec), '4BD': Math.round(pos(fo.deficitsAnterieurs)) };
      if (rec > P.foncier.microSeuil) al('attention', `Micro-foncier impossible au-delà de ${eur(P.foncier.microSeuil)} de loyers : le régime réel est obligatoire.`);
    }

    /* ---------- 4. Revenus de capitaux ---------- */
    const c = d.capitaux, opt = c.optionBareme;
    const div = pos(c.dividendes), intr = pos(c.interets);
    // Plus-values : moins-values antérieures imputées d'abord, abattements ensuite (brochure IR, 2074)
    const pvBrut = pos(c.plusValues), pvDirBrut = pos(c.pvDirigeant), mv = pos(c.moinsValues);
    const mvSurPv = Math.min(mv, pvBrut), mvSurDir = Math.min(mv - mvSurPv, pvDirBrut), mvReste = mv - mvSurPv - mvSurDir;
    const pv = pvBrut - mvSurPv, pvDir = pvDirBrut - mvSurDir;
    const afd = Math.min(pos(c.abattFixeDirigeant), P.pvDirigeantAbattFixe, pvDir);
    const sg = opt ? Math.min(pos(c.abattementDureeDetention), pv) : 0;
    const sl = opt && !afd ? Math.min(pos(c.abattRenforce), pvDir) : 0;
    const pea = pos(c.pea), cr = pos(c.crypto), perProd = pos(c.perProduits);
    // Assurance-vie : abattement imputé dans l'ordre 2CH, 2DH, 2VV, 2WW
    const avCH = pos(c.avAvant2017), avDH = pos(c.avPl), avVV = pos(c.assuranceVie), avWW = pos(c.avSup150k);
    const avXX = pos(c.avMoins8Pl), avYY = pos(c.avMoins8Avant2017), avZZ = pos(c.avMoins8);
    let abRest = couple ? P.assuranceVie.abattCouple : P.assuranceVie.abattSeul;
    const avAb = {};
    for (const [k, v] of [['CH', avCH], ['DH', avDH], ['VV', avVV], ['WW', avWW]]) { avAb[k] = Math.min(v, abRest); abRest -= avAb[k]; }
    const avAbatt = avAb.CH + avAb.DH + avAb.VV + avAb.WW;
    const avTotal = avCH + avDH + avVV + avWW + avXX + avYY + avZZ;
    // BSPCE et actions gratuites
    const b19 = pos(c.bspce19), b30 = pos(c.bspce30), b128 = pos(c.bspce), bEx = pos(c.bspceExercice);
    const agaG = pos(c.agaGain), agaRetenu = Math.min(agaG, P.aga.seuil), agaBar = agaRetenu * (1 - P.aga.abatt);
    let capBareme = 0, pfuBase = 0, avImpot = 0, bspceImpot = 0, cryptoImpot = 0, rfrPlus = 0, credit2DH = 0;
    const L = (libelle, brut, abattement) => detail.push({ libelle, brut: r2(brut), abattement: r2(abattement), net: r2(brut - abattement) });
    const modeLib = opt ? 'option barème' : 'PFU 12,8 %, hors barème';
    const auChoix = (lib, brut, ab) => { // PFU, ou barème avec l'option 2OP
      if (!brut) return;
      if (opt) capBareme += brut - ab; else { pfuBase += brut - ab; rfrPlus += brut - ab; }
      rfrPlus += ab;
      L(`${lib} (${modeLib})`, brut, ab);
    };
    if (opt && div) { const ab = div * P.abattementDividendes; capBareme += div - ab; rfrPlus += ab; L('Dividendes (option barème, abattement 40 %)', div, ab); }
    else if (div) { pfuBase += div; rfrPlus += div; L('Dividendes (PFU 12,8 %, hors barème)', div, 0); }
    auChoix('Intérêts', intr, 0);
    auChoix('Plus-values de cession de titres', pv, sg);
    auChoix('Plus-value du dirigeant partant à la retraite', pvDir, afd + sl);
    auChoix('Gain de PEA clôturé avant 5 ans', pea, 0);
    auChoix('Assurance-vie de moins de 8 ans, primes depuis 2017', avZZ, 0);
    auChoix('Sortie de PER en capital, part des gains', perProd, 0);
    auChoix('BSPCE, gain de cession', b128, 0);
    if (mv) {
      et('Moins-values antérieures imputées', r2(mvSurPv + mvSurDir), 'sur les plus-values de l\'année, avant abattements');
      if (mvReste > 0) al('info', `Moins-values : ${eur(mvReste)} restent reportables sur les plus-values des années suivantes (10 ans au plus).`);
      al('info', 'Moins-values : sur la vraie déclaration, la 2074 fait l\'imputation et la ligne 3VG reçoit la plus-value nette.');
    }
    if (pos(c.abattementDureeDetention) && !opt) al('info', 'Abattement pour durée de détention (3SG) ignoré : il ne joue qu\'avec l\'option pour le barème (2OP), pour des titres achetés avant 2018.');
    else if (sg > 0) al('info', 'Abattement pour durée de détention (3SG) : seulement pour les titres achetés avant le 01/01/2018, avec l\'option pour le barème.');
    if (pos(c.abattRenforce) && !opt) al('info', 'Abattement renforcé (3SL) ignoré : il ne joue qu\'avec l\'option pour le barème (2OP).');
    if (pos(c.abattRenforce) && opt && afd) al('attention', 'Abattement renforcé (3SL) ignoré : il ne se cumule pas avec l\'abattement fixe de 500 000 € (3VA). Garde celui qui est le plus avantageux.');
    if (pos(c.abattFixeDirigeant) > P.pvDirigeantAbattFixe) al('info', `Abattement fixe du dirigeant limité à ${eur(P.pvDirigeantAbattFixe)} (600 000 € pour une cession à de jeunes agriculteurs, non simulé).`);
    if (pvDirBrut && !pos(c.abattFixeDirigeant) && !pos(c.abattRenforce)) al('info', 'Plus-value du dirigeant (3UA) sans abattement saisi : l\'abattement fixe de 500 000 € (3VA) se demande sur la 2074-DIR.');
    if (pea) al('info', 'PEA : les prélèvements sociaux sont déjà retenus par la banque à la clôture ; ils sont affichés ici pour information.');
    // Assurance-vie de 8 ans et plus
    if (avCH) { const n = avCH - avAb.CH; capBareme += n; rfrPlus += avAb.CH; L('Assurance-vie de 8 ans et plus, primes avant 2017 (barème)', avCH, avAb.CH); }
    if (avDH) { credit2DH = avAb.DH * P.assuranceVie.taux; rfrPlus += avDH; L('Assurance-vie, déjà soumise au prélèvement libératoire de 7,5 %', avDH, avAb.DH); }
    for (const [k, v, lib, taux] of [['VV', avVV, 'encours de 150 000 € au plus', P.assuranceVie.taux], ['WW', avWW, 'part au-delà de 150 000 €', P.assuranceVie.tauxSup]]) {
      if (!v) continue;
      const n = v - avAb[k];
      if (opt) { capBareme += n; rfrPlus += avAb[k]; L(`Assurance-vie de 8 ans et plus, ${lib} (option barème)`, v, avAb[k]); }
      else { avImpot += n * taux; rfrPlus += v; L(`Assurance-vie de 8 ans et plus, ${lib} (${pct(taux)}, hors barème)`, v, avAb[k]); }
    }
    if (avYY) { capBareme += avYY; L('Assurance-vie de moins de 8 ans, primes avant 2017 (barème)', avYY, 0); }
    if (avXX) { rfrPlus += avXX; L('Assurance-vie de moins de 8 ans, déjà soumise au prélèvement libératoire', avXX, avXX); }
    if (avTotal) al('info', `Assurance-vie : abattement de ${eur(couple ? P.assuranceVie.abattCouple : P.assuranceVie.abattSeul)} par an sur les contrats de 8 ans et plus, imputé d'abord sur 2CH, puis 2DH, 2VV et 2WW. Les prélèvements sociaux sont en général déjà retenus par l'assureur.`);
    if (credit2DH) al('info', `Assurance-vie 2DH : le prélèvement libératoire déjà payé sur la part couverte par l'abattement est rendu par un crédit d'impôt de ${eur(credit2DH)}.`);
    // BSPCE à taux propres
    if (b19) { bspceImpot += b19 * P.bspce.taux19; rfrPlus += b19; L('BSPCE, gain à 19 % (3SJ)', b19, 0); }
    if (b30) { bspceImpot += b30 * P.bspce.taux30; rfrPlus += b30; L('BSPCE, gain à 30 % (3SK)', b30, 0); }
    if (bEx) { pfuBase += bEx; rfrPlus += bEx; L('BSPCE, gain d\'exercice (3PC, 12,8 %)', bEx, 0); }
    // Actions gratuites jusqu'à 300 000 € : barème après abattement de 50 %, hors prélèvement à la source
    if (agaG) {
      L('Actions gratuites, gain d\'acquisition (abattement de 50 %, barème)', agaRetenu, agaRetenu - agaBar);
      rfrPlus += agaRetenu - agaBar; horsPas += agaBar;
      if (agaG > P.aga.seuil) al('attention', `Actions gratuites : seuls ${eur(P.aga.seuil)} profitent de l'abattement de 50 %. Saisis le reste (${eur(agaG - P.aga.seuil)}) dans « Actions gratuites au-delà de 300 000 € » du déclarant concerné.`);
      al('info', 'Actions gratuites : la contribution salariale de 10 % sur la part jusqu\'à 300 000 € et l\'abattement des dirigeants partant à la retraite (1VZ) ne sont pas simulés.');
    }
    // Crypto-actifs : 12,8 %, ou barème avec l'option 3CN
    if (cr) {
      if (c.cryptoBareme) { capBareme += cr; L('Plus-values sur crypto-actifs (option barème 3CN)', cr, 0); }
      else { cryptoImpot = cr * P.pfu; rfrPlus += cr; L('Plus-values sur crypto-actifs (12,8 %, hors barème)', cr, 0); }
      al('info', `Crypto-actifs : exonération si le total des cessions de l'année ne dépasse pas ${eur(P.cryptoSeuilCessions)}. L'option pour le barème des cryptos (3CN) est distincte de 2OP.`);
    }
    const pfu = pfuBase * P.pfu;
    let csgDed = 0;
    if (opt) {
      const baseCsg = pos(c.csgDeductible) || (div + intr);
      csgDed = baseCsg * P.csgDeductible;
    } else if (pos(c.csgDeductible) > 0) al('info', 'CSG déductible (2BH) ignorée : elle ne joue qu\'avec l\'option pour le barème (2OP).');
    if (an === '2025' && (div || intr)) al('attention', 'Prélèvements sociaux 2025 : 17,2 % sur dividendes et intérêts (prélevés à la source en 2025), 18,6 % sur plus-values et crypto. Les fichiers 03 et 04 du cours indiquent 18,6 % sur dividendes et intérêts dès 2025.');

    /* ---------- 5. Revenu brut global ---------- */
    let rbg = salNetTotal + pensNetTotal + perCapTotal + microBareme + foncierNet + capBareme + agaBar - deficitFoncierGlobal - defBncPro;
    et('Revenu brut global', r2(rbg), 'salaires et pensions nets + indépendants et meublés + foncier + capitaux au barème - déficits');
    if (rbg < 0) { al('attention', `Déficit global de ${eur(-rbg)} : reportable sur le revenu global des 6 années suivantes.`); rbg = 0; }

    /* ---------- 6. Charges déductibles ---------- */
    let reste = rbg;
    const deduire = m => { const x = Math.min(reste, Math.max(0, m)); reste -= x; return x; };
    const niches = [];
    const ajouterNiche = o => niches.push(Object.assign({ perdu: 0, perduPlafonnementGlobal: 0, rembourse: 0, plafondSaisie: null, plafondAtteint: false }, o));
    const csgRet = deduire(csgDed);
    if (csgRet) et('CSG déductible', r2(csgRet), pos(c.csgDeductible) ? '6,8 % de la base 2BH' : '6,8 % des dividendes et intérêts (2BH non renseignée)');

    const deductions = {};
    const dedNiche = (id, plafond, texte) => {
      const n = NA.find(x => x.id === id);
      if (!n) return 0;
      const v = niv(id), pl = plafond == null ? v : Math.min(v, plafond);
      const ret = deduire(pl);
      deductions[id] = ret;
      ajouterNiche({ id, nom: n.nom, saisi: v, avantage: r2(ret), retenu: r2(ret), perdu: r2(v - ret), plafondSaisie: plafond, plafondAtteint: plafond != null && v > plafond });
      if (ret) et(n.nom + ' (' + n.cases.join(', ') + ')', r2(ret), texte || '');
      return ret;
    };
    const nbMaj = ent(f.enfantsMajeursRattachables);
    dedNiche('pensionEnfantMajeur', P.pensionEnfantMajeur * Math.max(1, nbMaj), `plafond ${eur(P.pensionEnfantMajeur)} par enfant majeur`);
    if (niv('pensionEnfantMajeur') > 0 && !nbMaj) al('info', 'Pension à un enfant majeur : plafond compté pour un enfant, indique le nombre d\'enfants majeurs dans Foyer.');
    dedNiche('pensionAutres', null);
    dedNiche('autresDeductions', null);
    dedNiche('chargesMH', null);
    {
      const v = niv('accueil75'), nb = v > P.accueil75 ? 2 : 1;
      dedNiche('accueil75', P.accueil75 * nb, `${eur(P.accueil75)} par personne accueillie`);
      if (v > P.accueil75) al('info', `Accueil d'une personne de plus de 75 ans : plafond compté pour ${nb} personnes (${eur(P.accueil75)} chacune).`);
    }
    // PER
    const plafPer = k => {
      const i = k === 'd1' ? 1 : 2;
      const manuel = d.charges['plafondPer' + i];
      if (manuel != null) return { val: pos(manuel), auto: false, base: pos(manuel), report: 0 };
      const base = Math.min(P.per.max, Math.max(P.per.min, actPer[k] * P.per.taux));
      const report = d.charges['perReport' + i] ? somme((P.per.report || []).map(x => x.min)) : 0;
      return { val: base + report, auto: true, base, report };
    };
    const mutu = couple && !!d.charges.perMutualisation;
    const ppTous = { d1: plafPer('d1'), d2: couple ? plafPer('d2') : null };
    if (d.charges.perMutualisation && !couple) al('info', 'Mutualisation des plafonds PER (6QR) : réservée aux couples mariés ou pacsés, ignorée.');
    for (const [id, k] of [['per1', 'd1'], ['per2', 'd2']]) {
      const n = NA.find(x => x.id === id), v = niv(id);
      if (!n) continue;
      if (k === 'd2' && !couple) {
        ajouterNiche({ id, nom: n.nom, saisi: v, avantage: 0, retenu: 0, perdu: r2(v) });
        if (v) al('info', 'PER du déclarant 2 ignoré : pas de déclaration commune.');
        continue;
      }
      const pp = Object.assign({}, ppTous[k]);
      if (mutu) {
        const autre = k === 'd1' ? 'd2' : 'd1', vAutre = niv(autre === 'd1' ? 'per1' : 'per2');
        const dispo = Math.max(0, ppTous[autre].val - vAutre);
        if (dispo > 0 && v > pp.val) {
          const pris = Math.min(dispo, v - pp.val);
          et(`PER : plafond du conjoint utilisé (6QR)`, r2(pris), `${eur(dispo)} de plafond non utilisé par l'autre déclarant`);
        }
        pp.val += dispo;
      }
      const ret = deduire(Math.min(v, pp.val));
      deductions[id] = ret;
      ajouterNiche({ id, nom: n.nom, saisi: v, avantage: r2(ret), retenu: r2(ret), perdu: r2(v - ret), plafondSaisie: r2(pp.val), plafondAtteint: v > pp.val, plafondPer: { base: r2(pp.base), report: r2(pp.report), auto: pp.auto } });
      if (ret) et(n.nom, r2(ret), `plafond ${eur(pp.val)}${pp.auto ? ' estimé (10 % des revenus d\'activité de l\'année' + (pp.report ? `, plus ${eur(pp.report)} de plafonds non utilisés` : '') + ')' : ' saisi (avis d\'impôt)'}`);
      const qui = k === 'd1' ? 'du déclarant 1' : 'du déclarant 2';
      if (v && pp.auto) al('attention', `Plafond PER ${qui} estimé à ${eur(pp.val)} : le vrai plafond figure sur l'avis d'impôt (il porte sur les revenus de l'année précédente). Montant approximatif.`);
      if (pp.auto && pp.report) al('info', `Plafond PER ${qui} : ${eur(pp.report)} de plafonds non utilisés des années ${(P.per.report || []).map(x => x.an).join(', ')} ajoutés au minimum légal de chaque année (10 % du PASS). Si tes revenus d'activité dépassaient environ ${eur(10 * P.per.report[0].min)} ces années-là, le report est plus élevé. Les cotisations de retraite d'entreprise (article 83, abondement PERCO, cases 6QS et 6QT) le réduisent. Le chiffre exact est sur ton avis d'impôt.`);
    }
    const defAnt = deduire(pos(d.charges.deficitsGlobauxAnterieurs));
    if (defAnt) et('Déficits globaux antérieurs', r2(defAnt), '');
    const rng = reste;
    et('Revenu net global', r2(rng), 'revenu brut global - charges déductibles');

    /* ---------- 7. Abattements spéciaux et revenu imposable ---------- */
    const nbAge = ((f.age65_1 || f.invalide1) ? 1 : 0) + (couple && (f.age65_2 || f.invalide2) ? 1 : 0);
    let abAge = 0;
    if (nbAge) {
      if (rng <= P.ageInvalide.seuil1) abAge = P.ageInvalide.abatt1 * nbAge;
      else if (rng <= P.ageInvalide.seuil2) abAge = P.ageInvalide.abatt2 * nbAge;
    }
    const abN = ent(f.rattachesMaries) * P.rattacheMarie;
    const abSpec = Math.min(rng, abAge + abN);
    if (abAge) et('Abattement personnes âgées ou invalides', abAge, `${nbAge} personne(s), revenu net global ${rng <= P.ageInvalide.seuil1 ? '≤ ' + eur(P.ageInvalide.seuil1) : '≤ ' + eur(P.ageInvalide.seuil2)}`);
    if (abN) { et('Abattement enfants mariés rattachés (N)', abN, `${eur(P.rattacheMarie)} par personne rattachée`); al('info', 'Rattachement d\'un enfant marié : le conjoint et les enfants du rattaché ouvrent aussi droit à l\'abattement, compte chaque personne.'); }
    const rni = Math.max(0, Math.round(rng - abSpec));
    et('Revenu net imposable', rni, 'arrondi à l\'euro');

    /* ---------- 8. Parts et impôt au barème ---------- */
    const parts = calcParts(f, couple);
    et('Nombre de parts', String(parts.total).replace('.', ','), [`base ${parts.base}`, parts.personnesACharge ? `personnes à charge ${String(parts.personnesACharge).replace('.', ',')}` : '', ...parts.motifs].filter(Boolean).join(', '));
    const qfDe = (r, trace) => {
      if (vlNet > 0 && r > 0) {
        const tot = quotient(r + vlNet, parts, P), k = r / (r + vlNet);
        if (trace) et('Taux effectif (versement libératoire)', r2(tot.brut), `impôt sur ${eur(r + vlNet)} × ${eur(r)} / ${eur(r + vlNet)}`);
        return Object.assign({}, tot, { I: tot.I * k, A: tot.A * k, B: tot.B * k, C: tot.C * k, H: tot.H * k, brut: tot.brut * k, avantageQF: tot.avantageQF * k, plafonnementQF: tot.plafonnementQF * k });
      }
      return quotient(r, parts, P);
    };
    const qf = qfDe(rni, true);
    const exc = pos(R.exceptionnels);
    let impotQuotient = 0, qfExc = null;
    if (exc > 0) {
      qfExc = qfDe(rni + exc / 4, false);
      impotQuotient = Math.max(0, 4 * (qfExc.brut - qf.brut));
    }
    et('Impôt au barème avec toutes les parts', r2(qf.I), `${String(parts.total).replace('.', ',')} parts`);
    if (qf.plafonne) {
      et('Impôt avec les parts de référence', r2(qf.A), `${parts.reference} part(s)`);
      et('Avantage maximal des demi-parts', r2(qf.B), parts.T ? 'plafond parent isolé puis demi-parts' : parts.L ? 'plafond case L' : `${eur(P.qf.demiPart)} par demi-part`);
      if (qf.H) et('Réductions complémentaires (veuf, invalidité)', r2(qf.H), 'dans la limite de l\'excédent');
      al('info', `Plafonnement du quotient familial : ${eur(qf.plafonnementQF)} d'impôt en plus par rapport au calcul avec toutes les parts.`);
    }
    let brut = qf.brut;
    et('Impôt brut après quotient familial', r2(brut), qf.plafonne ? 'impôt de référence - avantage maximal' : 'barème appliqué au quotient');
    if (exc > 0) {
      brut += impotQuotient;
      et('Revenus exceptionnels, système du quotient', r2(impotQuotient), `4 × (impôt sur ${eur(rni)} + ${eur(exc)} / 4 - impôt sur ${eur(rni)})`);
      al('info', `Revenus exceptionnels (${eur(exc)}) : imposés au quotient de 4, ce qui évite de les faire monter d'une tranche d'un coup. Les prélèvements sociaux dépendent de leur nature (salaire, indemnité) et ne sont pas simulés ici.`);
    }

    /* ---------- 8 bis. Réfaction outre-mer (art. 197 I 3 CGI) ---------- */
    const dom = (P.refactionDOM || {})[f.zone] || null;
    let refactionDOM = 0;
    if (dom) {
      refactionDOM = r2(Math.min(dom.plafond, dom.taux * Math.max(0, brut)));
      if (refactionDOM) {
        brut -= refactionDOM;
        et(`Réfaction outre-mer (${dom.libelle})`, refactionDOM, `${pct(dom.taux)} de l'impôt brut, ${eur(dom.plafond)} au plus`);
      }
      al('info', `Domicile fiscal en outre-mer (${dom.libelle}) : l'impôt est réduit de ${pct(dom.taux)}, dans la limite de ${eur(dom.plafond)}, avant la décote. C'est le domicile au 31/12 qui compte ; en cas de départ vers la métropole en cours d'année, la réfaction est calculée au prorata (non simulé).`);
    }

    /* ---------- 9. Décote ---------- */
    const dc = couple ? P.decote.couple : P.decote.seul;
    let decote = 0;
    if (brut > 0 && brut < dc.seuil) decote = Math.min(brut, Math.max(0, dc.forfait - P.decote.taux * brut));
    decote = r2(decote);
    if (decote) et('Décote', decote, `${eur(dc.forfait)} - ${pct(P.decote.taux)} × impôt brut`);
    const apresDecote = Math.max(0, brut - decote);

    /* ---------- 10. Réductions et crédits : avantages théoriques ---------- */
    const items = [];
    const nbE = ent(f.enfants), nbH = ent(f.enfantsAlternes), nbR = ent(f.invalidesACharge);
    const alterneSeul = nbE === 0 && nbH > 0;
    const limiteDons = P.dons.limiteRevenu * (rni + exc);
    // Coluche : 7UD et 7UQ
    const colUD = NA.find(n => n.id === 'donsColuche'), colUQ = NA.find(n => n.id === 'donsColucheFin2025');
    const ud = niv('donsColuche'), uq = colUQ ? niv('donsColucheFin2025') : 0;
    let udRet = 0, uqRet = 0;
    if (colUQ && uq > 0) { udRet = Math.min(ud, colUQ.plafondCumul); uqRet = Math.min(uq, colUQ.plafondCumul - udRet); }
    else if (colUD) udRet = Math.min(ud, colUD.plafond);
    let excesDons75 = (ud - udRet) + (uq - uqRet);
    // Partis : servis avant les dons à 66 % dans la limite de 20 % (l'excédent des dons à 66 % est reportable, pas celui des partis)
    const partisN = NA.find(n => n.id === 'donsPartis');
    const plafPartis = couple ? P.dons.partisParFoyer : P.dons.partisParPersonne;
    const partisBase = Math.min(niv('donsPartis'), plafPartis);
    let partisRet = 0, limite66 = limiteDons;
    // les dons à 75 % en excès sont connus après la boucle des dons75 : on prépare la limite dans la boucle
    let poolPme = plaf(P.pmePlafond, couple), poolFcpi = couple ? 24000 : 12000, jeiUtilise = 0;

    for (const n of NA) {
      if (n.type === 'deduction') continue;
      const v = niv(n.id);
      let avantage = 0, plafondSaisie = null, perdu = 0;
      const base = { id: n.id, nom: n.nom, type: n.type, rang: n.rang || 99, reportable: !!n.reportable, plafonnement: n.plafonnement, partPlafond: n.partPlafond || 1, calc: n.calc, avance60: !!n.avance60, remboursable: !!n.remboursable, saisi: v };
      switch (n.calc) {
        case 'garde': {
          let nb = ent(f.enfantsMoins6);
          if (!nb) { nb = 1; if (v) al('info', 'Frais de garde : plafond calculé pour un enfant, indique le nombre d\'enfants de moins de 6 ans dans Foyer.'); }
          plafondSaisie = P.garde.parEnfant * nb * (alterneSeul ? 0.5 : 1);
          avantage = n.taux * Math.min(v, plafondSaisie);
          perdu = n.taux * Math.max(0, v - plafondSaisie);
          break;
        }
        case 'domicile': {
          const ch = d.charges, n65 = (f.age65_1 ? 1 : 0) + (couple && f.age65_2 ? 1 : 0);
          const maj = P.domicile.majoration * (nbE + n65) + P.domicile.majoration / 2 * nbH;
          if (ch.emploiDomicileInvalidite) plafondSaisie = P.domicile.invalidite;
          else if (ch.emploiDomicile1reAnnee) plafondSaisie = Math.min(P.domicile.max1reAnnee, P.domicile.base1reAnnee + maj);
          else plafondSaisie = Math.min(P.domicile.max, P.domicile.base + maj);
          avantage = n.taux * Math.min(v, plafondSaisie);
          perdu = n.taux * Math.max(0, v - plafondSaisie);
          break;
        }
        case 'coluche': {
          if (n.plafondCumul) { plafondSaisie = n.plafondCumul - Math.min(ud, n.plafondCumul); avantage = n.taux * uqRet; }
          else { plafondSaisie = (colUQ && uq > 0) ? colUQ.plafondCumul : n.plafond; avantage = n.taux * udRet; }
          break;
        }
        case 'dons75': {
          plafondSaisie = n.plafond;
          const b = Math.min(v, n.plafond);
          avantage = n.taux * b;
          excesDons75 += v - b;
          break;
        }
        case 'dons66': {
          // la limite de 20 % est partagée avec les partis, servis en premier
          partisRet = Math.min(partisBase, limiteDons);
          limite66 = Math.max(0, limiteDons - partisRet);
          const b = v + excesDons75, ret = Math.min(b, limite66);
          plafondSaisie = Math.max(0, limite66 - excesDons75);
          avantage = n.taux * ret;
          if (excesDons75 > 0) et('Dons à 75 % au-delà du plafond, reportés à 66 %', r2(excesDons75), '');
          if (b > ret) al('attention', `Dons : ${eur(b - ret)} dépassent la limite de 20 % du revenu imposable (${eur(limiteDons)}), reportables sur les 5 années suivantes (7XS à 7XY). Base retenue : revenu net imposable, la notice parle du revenu net global, à vérifier.`);
          break;
        }
        case 'partis': {
          if (!NA.some(x => x.calc === 'dons66')) partisRet = Math.min(partisBase, limiteDons);
          plafondSaisie = Math.min(plafPartis, limiteDons);
          avantage = n.taux * partisRet;
          perdu = n.taux * (v - partisRet);
          break;
        }
        case 'renteSurvie': {
          plafondSaisie = P.renteSurvie.base + P.renteSurvie.parPac * (nbE + nbR) + P.renteSurvie.parPac / 2 * nbH;
          avantage = n.taux * Math.min(v, plafondSaisie);
          perdu = n.taux * Math.max(0, v - plafondSaisie);
          break;
        }
        case 'pme': {
          const b = Math.min(v, poolPme);
          poolPme -= b;
          plafondSaisie = b + poolPme;
          avantage = n.taux * b;
          if (v > b) al('info', `${n.nom} : ${eur(v - b)} de versements au-delà du plafond commun PME, ESUS et SFS, reportables sur les 4 années suivantes.`);
          break;
        }
        case 'fcpi': {
          // 7GQ (18 %) et 7GR (25 %) partagent un même plafond de souscriptions
          const b = Math.min(v, poolFcpi);
          poolFcpi -= b;
          plafondSaisie = b + poolFcpi;
          avantage = n.taux * b;
          perdu = n.taux * (v - b);
          break;
        }
        case 'jei': {
          plafondSaisie = plaf(n.plafond, couple);
          const brutJ = n.taux * Math.min(v, plafondSaisie);
          avantage = Math.min(brutJ, Math.max(0, P.jeiCumul - jeiUtilise));
          jeiUtilise += avantage;
          perdu = n.taux * Math.max(0, v - plafondSaisie) + (brutJ - avantage);
          if (brutJ > avantage) al('attention', `JEI et JEIR : réduction limitée à ${eur(P.jeiCumul)} cumulés sur 2024-2028 (cumul des années passées non pris en compte).`);
          break;
        }
        case 'sofica': {
          plafondSaisie = Math.min(P.soficaTaux * rng, P.soficaMax);
          avantage = n.taux * Math.min(v, plafondSaisie);
          perdu = n.taux * Math.max(0, v - plafondSaisie);
          break;
        }
        case 'autonomie': {
          plafondSaisie = (couple ? P.autonomie.couple : P.autonomie.seul) + P.autonomie.parPac * (nbE + nbR) + P.autonomie.parPac / 2 * nbH;
          avantage = n.taux * Math.min(v, plafondSaisie);
          perdu = n.taux * Math.max(0, v - plafondSaisie);
          if (v) al('info', 'Équipements pour l\'autonomie : plafond pluriannuel sur 5 ans, les dépenses des années précédentes ne sont pas déduites ici.');
          break;
        }
        case 'borne': {
          const pa = plaf(n.plafondAvantage, couple);
          plafondSaisie = pa / n.taux;
          avantage = Math.min(n.taux * v, pa);
          perdu = n.taux * v - avantage;
          break;
        }
        case 'syndicats': {
          plafondSaisie = P.syndicats.tauxRevenus * baseSyndicats;
          avantage = n.taux * Math.min(v, plafondSaisie);
          perdu = n.taux * Math.max(0, v - plafondSaisie);
          if (v && !plafondSaisie) al('info', 'Cotisations syndicales : aucun crédit sans salaires ni pensions, ou avec l\'option pour les frais réels (la cotisation est alors un frais).');
          break;
        }
        default: {
          if (n.mode === 'reduction') { avantage = v; break; }
          const pl = plaf(n.plafond, couple);
          const b = pl != null ? Math.min(v, pl) : v;
          const ann = (n.etalement && n.etalement.annees) || 1;
          plafondSaisie = pl;
          avantage = n.taux * b / ann;
          perdu = n.taux * Math.max(0, v - b) / ann;
          if (ann > 1 && v) et(n.nom + ', fraction annuelle', r2(avantage), `${pct(n.taux)} × ${eur(b)} / ${ann} ans`);
        }
      }
      items.push(Object.assign(base, { avantage: r2(avantage), plafondSaisie: plafondSaisie == null ? null : r2(plafondSaisie), plafondAtteint: plafondSaisie != null && v > plafondSaisie + 0.005, perduPropre: r2(perdu) }));
    }
    // Frais de scolarité (hors NICHES : nombre d'enfants dans Foyer)
    const sco = P.scolarite, coefSco = alterneSeul ? 0.5 : 1;
    const scoAv = (sco.college * ent(f.enfantsCollege) + sco.lycee * ent(f.enfantsLycee) + sco.superieur * ent(f.enfantsSup)) * coefSco;
    if (scoAv > 0) items.push({ id: 'scolarite', nom: 'Frais de scolarité (collège, lycée, supérieur)', type: 'reduction', rang: 6, reportable: false, plafonnement: 'hors', partPlafond: 1, avance60: false, saisi: 0, avantage: r2(scoAv), interne: true, perduPropre: 0 });

    /* ---------- 11. Imputation et plafonnement global des niches ---------- */
    const red = items.filter(x => x.type === 'reduction');
    const cre = items.filter(x => x.type === 'credit');
    red.forEach(x => { x.ordre = x.reportable ? 1000 + x.rang : x.rang; });
    red.sort((a, b) => a.ordre - b.ordre);
    const tous = red.concat(cre);
    tous.forEach(x => { x.limite = x.avantage; x.ecrete = 0; x.impute = 0; });
    const imputer = () => {
      let r = apresDecote;
      for (const x of red) { const dispo = Math.min(x.avantage, x.limite); x.impute = Math.min(dispo, Math.max(0, r)); r -= x.impute; }
      for (const x of cre) x.impute = Math.min(x.avantage, x.limite);
    };
    const compte = x => x.impute * x.partPlafond;
    const PG = P.plafonnementGlobal;
    const dans10 = tous.filter(x => x.plafonnement === '10k'), dans18 = tous.filter(x => x.plafonnement === '18k');
    const couper = (liste, montant) => {
      const ordre = [
        ...liste.filter(x => x.calc === 'pme').sort((a, b) => b.ordre - a.ordre),
        ...cre.filter(x => liste.includes(x)).reverse(),
        ...red.filter(x => liste.includes(x) && x.calc !== 'pme').sort((a, b) => b.ordre - a.ordre)
      ];
      for (const x of ordre) {
        if (montant <= 0.005) break;
        const cpt = compte(x);
        if (cpt <= 0) continue;
        const cut = Math.min(cpt, montant), reel = cut / x.partPlafond;
        x.impute -= reel; x.limite = x.impute; x.ecrete += reel; montant -= cut;
      }
    };
    let premier = null;
    for (let it = 0; it < 40; it++) {
      imputer();
      const c10 = somme(dans10.map(compte)), c18 = somme(dans18.map(compte));
      const total = Math.min(Math.min(c10, PG.base) + c18, PG.outreMer);
      const exces = c10 + c18 - total;
      if (!premier) premier = { c10, c18, exces };
      if (exces < 0.005) break;
      const ex10 = Math.max(0, c10 - PG.base);
      couper(dans10, ex10);
      couper(dans10.concat(dans18), exces - ex10);
    }
    imputer();
    const ecreteTotal = somme(tous.map(x => x.ecrete));
    const c10f = somme(dans10.map(compte)), c18f = somme(dans18.map(compte));
    const plafondAffiche = premier.c18 > 0 ? Math.min(PG.outreMer, PG.base + premier.c18) : PG.base;
    const plafonnementGlobal = {
      utilise: r2(premier.c10 + premier.c18), plafond: plafondAffiche, depasse: premier.exces > 0.005,
      reste: r2(Math.max(0, plafondAffiche - (premier.c10 + premier.c18))), ecrete: r2(ecreteTotal), retenu: r2(c10f + c18f)
    };
    if (plafonnementGlobal.depasse) {
      al('attention', `Plafonnement global des niches : ${eur(ecreteTotal)} d'avantages perdus (plafond ${eur(PG.base)}, porté à ${eur(PG.outreMer)} avec l'outre-mer et les SOFICA). L'excédent est imputé d'abord sur les réductions PME, ESUS et SFS (reportables 5 ans), puis dans l'ordre inverse d'imputation : ordre à vérifier.`);
      et('Plafonnement global des niches', r2(-ecreteTotal), `${eur(premier.c10 + premier.c18)} d'avantages pour ${eur(plafondAffiche)} autorisés`);
    }

    const reductions = somme(red.map(x => x.impute));
    red.filter(x => x.impute > 0).forEach(x => et('Réduction : ' + x.nom, r2(-x.impute), x.reportable ? 'imputée en dernier (reportable)' : ''));
    red.forEach(x => {
      const nonImpute = Math.min(x.avantage, x.limite) - x.impute;
      if (nonImpute > 0.5) {
        if (['censiBouvard', 'malraux', 'foretTravaux'].includes(x.id)) al('info', `${x.nom} : ${eur(nonImpute)} non imputés faute d'impôt suffisant, reportables sur les années suivantes.`);
        else al('attention', `${x.nom} : ${eur(nonImpute)} de réduction perdus faute d'impôt suffisant (les réductions ne sont pas remboursées).`);
      }
    });
    const apresReductions = apresDecote - reductions;

    /* ---------- 12. Impositions forfaitaires, CEHR, CDHR ---------- */
    const forfaitaires = pfu + avImpot + bspceImpot + cryptoImpot + vlImpot;
    if (pfu) et('Prélèvement forfaitaire unique 12,8 %', r2(pfu), 'dividendes, intérêts, plus-values et gains au taux forfaitaire');
    if (avImpot) et('Assurance-vie, prélèvement forfaitaire', r2(avImpot), `après abattement de ${eur(avAbatt)}`);
    if (cryptoImpot) et('Crypto-actifs, 12,8 %', r2(cryptoImpot), '');
    if (bspceImpot) et('BSPCE, taux de 19 % ou 30 %', r2(bspceImpot), '');
    if (vlImpot) et('Versement libératoire micro-entreprise', r2(vlImpot), 'déjà payé avec l\'URSSAF');

    const perDeduit = (deductions.per1 || 0) + (deductions.per2 || 0);
    const pvi = plusValueImmo(d.pvImmo, an);
    const pviRfr = pvi && !pvi.exoneree ? pvi.baseIR : 0;
    const rfr = Math.max(0, Math.round(rni + exc + perDeduit + vlNet + hsExo + rfrPlus + pviRfr));
    et('Revenu fiscal de référence (approché)', rfr, 'revenu imposable + revenus exceptionnels + PER déduits + revenus au prélèvement forfaitaire + exonérations' + (pviRfr ? ' + plus-value immobilière' : ''));
    al('info', 'Revenu fiscal de référence approché : certaines corrections (abattements particuliers, revenus exonérés rares) ne sont pas simulées.');

    const ce = couple ? P.cehr.couple : P.cehr.seul;
    let cehr = 0;
    for (let i = 0; i < ce.length; i++) {
      const de = ce[i][0], a = i + 1 < ce.length ? ce[i + 1][0] : Infinity;
      if (rfr > de) cehr += (Math.min(rfr, a) - de) * ce[i][1];
    }
    if (cehr) { et('Contribution exceptionnelle sur les hauts revenus', r2(cehr), `${pct(ce[0][1])} puis ${pct(ce[1][1])} du revenu fiscal de référence`); al('info', 'CEHR : le mécanisme de lissage des revenus exceptionnels n\'est pas simulé.'); }

    const cd = P.cdhr;
    let cdhr = 0;
    const seuilCd = couple ? cd.seuilCouple : cd.seuilSeul;
    if (rfr > seuilCd) {
      const maj = (couple ? cd.majCouple : 0) + cd.majPac * (nbE + nbH + nbR);
      cdhr = Math.max(0, cd.taux * rfr - (apresReductions + forfaitaires + cehr + maj));
      if (cdhr) et('Contribution différentielle sur les hauts revenus', r2(cdhr), `20 % du revenu fiscal de référence - (impôt + CEHR + majorations ${eur(maj)})`);
      al('attention', 'CDHR : décote d\'entrée (zone juste au-dessus du seuil), corrections du revenu de référence et acompte de décembre (8HR, 8HS) non simulés.' + (an !== '2025' ? ' Prorogation pour les revenus 2026 à vérifier.' : ''));
    }

    /* ---------- 13. Crédits, recouvrement ---------- */
    const ck = pos(c.acompte2CK) + credit2DH;
    const credNiches = somme(cre.map(x => x.impute));
    const credits = ck + credNiches;
    const avantCredits = apresReductions + forfaitaires + cehr + cdhr;
    if (pos(c.acompte2CK)) et('Crédit 2CK (acompte de 12,8 % déjà prélevé)', r2(-pos(c.acompte2CK)), 'imputé puis remboursé pour l\'excédent');
    if (credit2DH) et('Crédit assurance-vie 2DH (prélèvement libératoire rendu)', r2(-credit2DH), '7,5 % de l\'abattement imputé sur 2DH');
    cre.filter(x => x.impute > 0).forEach(x => et('Crédit : ' + x.nom, r2(-x.impute), 'remboursable'));
    // part remboursée : 2CK d'abord imputé, puis les crédits dans l'ordre de la liste
    let dispoImp = Math.max(0, avantCredits) - ck;
    cre.forEach(x => { const abs = Math.min(x.impute, Math.max(0, dispoImp)); dispoImp -= abs; x.rembourse = x.impute - abs; });
    const netCalc = avantCredits - credits;
    const Rc = P.recouvrement;
    let aPayer, recouvre = true;
    if (avantCredits > 0 && avantCredits < Rc.seuilAvantCredits) {
      recouvre = false; aPayer = -credits;
      al('info', `Impôt avant crédits inférieur à ${eur(Rc.seuilAvantCredits)} : il n'est pas mis en recouvrement, les crédits sont remboursés en entier.`);
    } else aPayer = netCalc;
    if (aPayer >= 0 && aPayer < Rc.seuilNet) { if (aPayer > 0) { recouvre = false; al('info', `Impôt net inférieur à ${eur(Rc.seuilNet)} : non recouvré.`); } aPayer = 0; }
    if (aPayer < 0 && -aPayer < Rc.seuilRestitution) { al('info', `Restitution inférieure à ${eur(Rc.seuilRestitution)} : non versée.`); aPayer = 0; }
    const net = Math.round(netCalc);
    aPayer = Math.round(aPayer);
    et(net < 0 ? 'Restitution' : 'Impôt net', net, 'impôt brut - décote - réductions + forfaitaires + CEHR + CDHR - crédits');

    /* ---------- 14. Prélèvements sociaux ---------- */
    const ps = P.ps;
    const psLignes = [
      ['Dividendes', div, ps.dividendes], ['Intérêts', intr, ps.interets], ['Plus-values mobilières', pv + pvDir, ps.plusValues],
      ['PEA (retenus par la banque)', pea, ps.plusValues],
      ['Crypto-actifs', cr, ps.crypto], ['Assurance-vie', avTotal, ps.assuranceVie], ['Sortie de PER, part des gains', perProd, ps.interets],
      ['Actions gratuites jusqu\'à 300 000 €', agaRetenu, ps.plusValues], ['BSPCE', b19 + b30 + b128 + bEx, ps.plusValues],
      ['Revenus fonciers', foncierNet, ps.foncier], ['Meublés', meubleNet, ps.meuble],
      ['BNC non professionnels', bncNonProNet, ps.bncNonPro]
    ].concat(membres.filter(k => k === 'd1' || k === 'd2').flatMap(k => {
      const g = pos(R[k].agaSup300k);
      return g ? [[`Actions gratuites au-delà de 300 000 €, ${nomM[k]} (prélèvements d'activité)`, g, P.aga.psActivite], [`Actions gratuites au-delà de 300 000 €, ${nomM[k]} (contribution salariale)`, g, P.aga.contribSalariale]] : [];
    })).filter(l => l[1] > 0).map(([libelle, base, taux]) => ({ libelle, base: r2(base), taux, montant: r2(base * taux) }));
    const psTotal = r2(somme(psLignes.map(l => l.montant)));
    const csgDeductibleAnSuivant = r2(P.csgDeductible * (foncierNet + meubleNet + bncNonProNet + (opt ? pv + pvDir : 0)));
    if (psTotal) et('Prélèvements sociaux', psTotal, psLignes.map(l => `${l.libelle} ${pct(l.taux)}`).join(', '));
    if (csgDeductibleAnSuivant) al('info', `CSG déductible l'an prochain : ${eur(csgDeductibleAnSuivant)} (6,8 % des revenus du patrimoine imposés au barème).`);

    /* ---------- 15. Avance de 60 % ---------- */
    let avance60 = 0.6 * somme(tous.filter(x => x.avance60).map(x => x.impute));
    if (avance60 < P.avance.seuil) avance60 = 0;
    avance60 = Math.round(avance60);
    if (avance60) al('info', `Avance de 60 % (${eur(avance60)}) versée mi-janvier sur la base des dépenses déclarées l'année précédente, puis régularisée à l'été.`);

    /* ---------- 16. Sortie ---------- */
    items.filter(x => !x.interne).forEach(x => {
      const nonImpute = x.type === 'reduction' ? Math.max(0, Math.min(x.avantage, x.limite) - x.impute) : 0;
      ajouterNiche({
        id: x.id, nom: x.nom, saisi: x.saisi, avantage: x.avantage, retenu: r2(x.impute),
        perdu: r2(x.perduPropre + nonImpute), perduPlafonnementGlobal: r2(x.ecrete), rembourse: r2(x.rembourse || 0),
        plafondSaisie: x.plafondSaisie, plafondAtteint: x.plafondAtteint
      });
    });
    const ordreNA = NA.map(n => n.id);
    niches.sort((a, b) => ordreNA.indexOf(a.id) - ordreNA.indexOf(b.id));

    return {
      annee: an, statut: P.statut, loi: P.loi,
      parts: { base: parts.base, personnesACharge: parts.personnesACharge, majorations: parts.majorations, total: parts.total, reference: parts.reference },
      rbg: r2(rbg), rng: r2(rng), rni, rfr,
      revenus: { detail, salaires: r2(salNetTotal), pensions: r2(pensNetTotal), micro: r2(microBareme), foncier: r2(foncierNet), capitauxBareme: r2(capBareme), deficitFoncier: r2(deficitFoncierGlobal), reportFoncier: r2(reportFoncier), casesFoncier, exceptionnels: r2(exc), deficitBncPro: r2(defBncPro), lmnp },
      deductions: { csg: r2(csgRet), abattementsSpeciaux: r2(abSpec), deficitsAnterieurs: r2(defAnt) },
      impot: {
        bareme: r2(qf.I), brut: r2(brut + refactionDOM), refactionDOM, decote, apresDecote: r2(apresDecote), reductions: r2(reductions),
        impositionsForfaitaires: r2(forfaitaires), pfu: r2(pfu), cehr: r2(cehr), cdhr: r2(cdhr), credits: r2(credits),
        avantCredits: r2(avantCredits), net, aPayer, recouvre,
        avantageQF: r2(qf.avantageQF), plafonnementQF: r2(qf.plafonnementQF), plafonneQF: qf.plafonne,
        tmi: qfExc ? qfExc.tmi : qf.tmi, tauxMoyen: rfr > 0 ? Math.max(0, netCalc) / rfr : 0, quotientExceptionnels: r2(impotQuotient)
      },
      pvImmo: pvi,
      niches, scolarite: r2(scoAv), plafonnementGlobal,
      ps: { total: psTotal, lignes: psLignes, csgDeductibleAnSuivant },
      avance60, etapes, alertes,
      avertissements: (P.avertissements || []).slice(),
      pasBase: {
        // Les colonnes des personnes à charge sont regroupées : leurs revenus relèvent du taux du foyer
        membres: Object.fromEntries(['d1', 'd2', 'pac'].map(k => {
          const ks = k === 'pac' ? PACS : [k];
          const s = f => somme(ks.map(j => pasM[j][f]));
          return [k, { ras: r2(s('sal') + s('pens')), net: r2(s('salNet') + s('pensNet')), independants: r2(Math.max(0, indPro[k] - indVl[k]) + s('gerNet')) }];
        })),
        foncier: r2(foncierNet - deficitFoncierGlobal), meubles: r2(meubleNet), bncNonPro: r2(bncNonProNet),
        capitauxBareme: r2(capBareme), horsPas: r2(horsPas), versementLiberatoire: r2(vlNet), vlImpot: r2(vlImpot), exceptionnels: r2(exc)
      }
    };
  }

  /* ------------------------------------------------------------------ */
  /* Pistes d'optimisation                                               */
  /* ------------------------------------------------------------------ */
  function pistes(dIn) {
    const d = normaliser(dIn), base = calculer(d), out = [];
    const couple = d.foyer.situation === 'marie' || d.foyer.situation === 'pacse';
    const essai = mut => { const x = clone(d); mut(x); return calculer(x); };
    const tmi = base.impot.tmi;
    // PER jusqu'au plafond
    for (const [id, k] of [['per1', 'déclarant 1'], ['per2', 'déclarant 2']]) {
      if (id === 'per2' && !couple) continue;
      const n = base.niches.find(x => x.id === id);
      if (!n || n.plafondSaisie == null) continue;
      const manque = n.plafondSaisie - n.saisi;
      if (manque < 100 || tmi < 0.11) continue;
      const r = essai(x => { x.niches[id] = n.plafondSaisie; });
      const g = base.impot.net - r.impot.net;
      if (g > 20) out.push({ titre: `Verser ${eur(manque)} de plus sur le PER (${k})`, gain: Math.round(g), detail: `Déduction jusqu'au plafond de ${eur(n.plafondSaisie)} à ta tranche de ${pct(tmi)}. Effort réel ${eur(manque - g)}. L'argent est bloqué jusqu'à la retraite et le capital sera imposé à la sortie.`, nicheId: id });
    }
    // Option barème ou PFU
    const c = d.capitaux;
    if (['dividendes', 'interets', 'plusValues', 'pvDirigeant', 'pea', 'assuranceVie', 'avSup150k', 'avMoins8', 'perProduits', 'bspce'].some(k => pos(c[k]) > 0)) {
      const r = essai(x => { x.capitaux.optionBareme = !x.capitaux.optionBareme; });
      const g = (base.impot.net + base.ps.total) - (r.impot.net + r.ps.total);
      if (g > 10) out.push({
        titre: c.optionBareme ? 'Renoncer à l\'option pour le barème (PFU à 12,8 %)' : 'Cocher l\'option pour le barème (case 2OP)',
        gain: Math.round(g),
        detail: 'L\'option vaut pour tous les revenus de capitaux de l\'année. ' + (c.optionBareme ? 'Le PFU est plus favorable à ta tranche.' : 'Le barème profite de l\'abattement de 40 % sur les dividendes et de la CSG déductible.'),
        nicheId: null
      });
    }
    // Rattachement d'un enfant majeur plutôt qu'une pension
    const nbMaj = ent(d.foyer.enfantsMajeursRattachables), pen = pos(d.niches.pensionEnfantMajeur);
    if (nbMaj > 0 && pen > 0) {
      const r = essai(x => { x.niches.pensionEnfantMajeur = 0; x.foyer.enfants = ent(x.foyer.enfants) + nbMaj; });
      const g = base.impot.net - r.impot.net;
      out.push({
        titre: g > 0 ? 'Rattacher l\'enfant majeur plutôt que verser une pension déductible' : 'La pension déductible reste plus intéressante que le rattachement',
        gain: Math.max(0, Math.round(g)),
        detail: `Comparaison sans les revenus de l'enfant : en cas de rattachement, ses revenus s'ajoutent à ceux du foyer. Écart : ${eur(Math.abs(g))}.`,
        nicheId: 'pensionEnfantMajeur'
      });
    }
    // Plafonnement global dépassé
    if (base.plafonnementGlobal.depasse) {
      out.push({ titre: 'Étaler tes investissements défiscalisants', gain: Math.round(base.plafonnementGlobal.ecrete), detail: `Le plafond global écrête ${eur(base.plafonnementGlobal.ecrete)} cette année. Reporter une souscription sur l'an prochain ou passer par des niches hors plafond (Malraux, monuments historiques, dons).`, nicheId: null });
    }
    // Frais réels
    const sal = ['d1', 'd2'].filter(k => k === 'd1' || couple).filter(k => pos(d.revenus[k].salaires) + pos(d.revenus[k].gerant) > 0 && !d.revenus[k].fraisReelsOption);
    sal.forEach(k => {
      const s = pos(d.revenus[k].salaires) + pos(d.revenus[k].gerant), P = params(d.annee);
      const ab = Math.min(P.salaires.max, Math.max(P.salaires.min, s * P.salaires.taux));
      out.push({ titre: `Comparer avec les frais réels (${k === 'd1' ? 'déclarant 1' : 'déclarant 2'})`, gain: 0, detail: `Les frais réels deviennent intéressants au-delà de ${eur(ab)} (trajets, repas, double résidence, formation).`, nicheId: null });
    });
    // Micro-foncier ou réel
    if (d.foncier.regime !== 'reel' && pos(d.foncier.recettes) > 0) {
      out.push({ titre: 'Comparer le micro-foncier avec le régime réel', gain: 0, detail: `Le réel devient intéressant si charges et intérêts dépassent 30 % des loyers, soit ${eur(pos(d.foncier.recettes) * 0.3)}. Option pour 3 ans.`, nicheId: null });
    }
    return out.sort((a, b) => b.gain - a.gain);
  }

  /* ------------------------------------------------------------------ */
  /* Enfant majeur : rattaché au foyer des parents ou foyer séparé       */
  /* ------------------------------------------------------------------ */
  function rattachement(dIn) {
    const d = normaliser(dIn), an = d.annee, P = params(an), f = d.foyer, ra = d.rattachement;
    if (ent(f.enfants) < 1) {
      return { possible: false, message: 'Ajoute l\'enfant dans « Enfants à charge » (Foyer) et saisis ses revenus dans la colonne « Personne à charge 1 » (Revenus) : la comparaison part du dossier où il est rattaché.' };
    }
    const resume = r => ({ impot: r.impot.aPayer, ps: r.ps.total, total: Math.round(r.impot.aPayer + r.ps.total), rni: r.rni, parts: r.parts.total, tmi: r.impot.tmi, rfr: r.rfr });
    const A = calculer(d);
    // Scénario séparé, côté parents : un enfant de moins, pension déductible
    const bp = clone(d);
    bp.foyer.enfants = ent(f.enfants) - 1;
    if (ra.superieur && ent(f.enfantsSup) > 0) bp.foyer.enfantsSup = ent(f.enfantsSup) - 1;
    bp.foyer.enfantsInvalides = Math.min(ent(f.enfantsInvalides), bp.foyer.enfants);
    bp.revenus.pac = personne(); // l'enfant comparé est celui de la colonne 1
    const forfaitUnitaire = pos(P.forfaitHebergementEnfant);
    const forfait = ra.heberge ? forfaitUnitaire : 0;
    const dejaPension = pos(d.niches.pensionEnfantMajeur);
    const nbMaj = ent(f.enfantsMajeursRattachables);
    bp.niches.pensionEnfantMajeur = dejaPension + pos(ra.pension) + forfait;
    bp.foyer.enfantsMajeursRattachables = (dejaPension > 0 ? Math.max(1, nbMaj) : 0) + 1;
    const Bp = calculer(bp);
    const nicheRet = r => { const n = r.niches.find(x => x.id === 'pensionEnfantMajeur'); return n ? n.retenu : 0; };
    const deduite = Math.max(0, r2(nicheRet(Bp) - nicheRet(A)));
    // Scénario séparé, côté enfant : son propre foyer, il déclare la pension déduite par les parents
    const be = dossierVide(an);
    be.foyer.zone = f.zone;
    be.revenus.d1 = Object.assign(personne(), clone(d.revenus.pac));
    be.revenus.d1.pensions = pos(be.revenus.d1.pensions) + deduite;
    const Be = calculer(be);
    const rattache = { parents: resume(A), enfant: null, total: 0 };
    rattache.total = rattache.parents.total;
    const seul = { parents: resume(Bp), enfant: resume(Be), total: 0 };
    seul.total = seul.parents.total + seul.enfant.total;
    const notes = [
      'Rattachement possible si l\'enfant a moins de 21 ans au 1er janvier de l\'année des revenus, ou moins de 25 ans s\'il fait des études (art. 6, 3 CGI). Il le demande chaque année, par une lettre signée jointe à la déclaration des parents.',
      'Pension déductible plafonnée à ' + eur(P.pensionEnfantMajeur) + ' par enfant, à condition qu\'elle réponde à un vrai besoin et soit justifiée (virements, factures)' + (ra.heberge ? ` ; l'hébergement et la nourriture sous le toit des parents sont comptés pour ${eur(forfaitUnitaire)} sans justificatif` : '') + '. Ce que les parents déduisent, l\'enfant le déclare en pension reçue.',
      'Foyer séparé : l\'enfant peut ouvrir un LEP s\'il remplit la condition de revenu ; rattaché, il ne le peut pas.',
      'Non simulés : aides CAF et APL, bourses (calculées sur le revenu des parents dans tous les cas), taxe d\'habitation, mutuelle.',
      'Les revenus de capitaux et les réductions d\'impôt restent chez les parents dans les deux scénarios. L\'enfant comparé est celui de la colonne « Personne à charge 1 » ; les autres colonnes restent chez les parents.'
    ];
    if (ra.heberge && !forfaitUnitaire) notes.push('Forfait hébergement et nourriture non renseigné pour cette année : compté à 0 €.');
    if (!pos(ra.pension) && !ra.heberge) notes.push('Aucune pension ni hébergement saisis : le scénario séparé suppose que les parents ne déduisent rien.');
    return {
      possible: true, annee: an, rattache, seul,
      ecart: Math.round(seul.total - rattache.total),
      pension: { saisie: r2(pos(ra.pension)), forfait: r2(forfait), deduite },
      notes
    };
  }

  /* ------------------------------------------------------------------ */
  /* Même dossier, autres années                                         */
  /* ------------------------------------------------------------------ */
  function autresAnnees(dIn) {
    const d = normaliser(dIn);
    return annees().map(a => {
      const x = clone(d);
      x.annee = a.id;
      const ids = nichesAn(a.id).map(n => n.id);
      const ignorees = Object.keys(d.niches)
        .filter(id => pos(d.niches[id]) > 0 && !ids.includes(id))
        .map(id => { const n = F.NICHES.find(z => z.id === id); return n ? n.nom : id; });
      const r = calculer(x);
      return {
        annee: a.id, libelle: a.libelle, statut: a.statut, courante: a.id === d.annee,
        net: r.impot.net, aPayer: r.impot.aPayer, ps: r.ps.total, total: Math.round(r.impot.aPayer + r.ps.total),
        rni: r.rni, rfr: r.rfr, tmi: r.impot.tmi, parts: r.parts.total, ignorees
      };
    });
  }

  /* ------------------------------------------------------------------ */
  /* Prélèvement à la source (art. 204 H et 204 M CGI) : estimation      */
  /* Taux du foyer = impôt (avant réductions et crédits) afférent aux    */
  /* revenus prélevés / ces revenus. Le vrai taux est sur l'avis.        */
  /* ------------------------------------------------------------------ */
  function pas(dIn) {
    const d = normaliser(dIn), an = d.annee, P = params(an), PP = P.pas || {};
    const couple = d.foyer.situation === 'marie' || d.foyer.situation === 'pacse';
    const etapes = [], alertes = [];
    const et = (libelle, valeur, formule) => etapes.push({ libelle, valeur, formule: formule || '' });
    const al = (niveau, texte) => { if (!alertes.some(a => a.texte === texte)) alertes.push({ niveau, texte }); };
    const arr = x => Math.round(x * 1000) / 1000; // taux arrondi au dixième de point
    const r = calculer(d), pb = r.pasBase;
    let r0 = r;
    if (pb.exceptionnels > 0) { const x = clone(d); x.revenus.exceptionnels = 0; r0 = calculer(x); }
    const irBase = pos(r0.impot.apresDecote);
    const M = pb.membres;
    const fo = Math.max(0, pb.foncier), me = Math.max(0, pb.meubles), bn = Math.max(0, pb.bncNonPro);
    const communsCat = fo + me + bn;
    const netPAS = somme(['d1', 'd2', 'pac'].map(k => M[k].net + M[k].independants)) + communsCat;
    const totalNet = netPAS + Math.max(0, pb.capitauxBareme) + Math.max(0, pb.horsPas || 0);
    const partPAS = totalNet > 0 ? Math.min(1, Math.max(0, netPAS / totalNet)) : 0;
    const irPAS = irBase * partPAS;
    const baseK = k => M[k].ras + M[k].independants;
    const denom = Math.max(0, baseK('d1') + baseK('d2') + baseK('pac') + communsCat);
    const tauxBrut = denom > 0 ? irPAS / denom : 0;
    const taux = arr(tauxBrut);
    et('Impôt du foyer avant réductions et crédits', r2(irBase), pb.exceptionnels > 0 ? 'hors revenus exceptionnels' : 'après décote');
    if (partPAS < 1) et('Part de cet impôt due aux revenus prélevés', r2(irPAS), `${pct(partPAS)} des revenus nets (revenus du capital au barème et revenus hors prélèvement exclus)`);
    et('Revenus soumis au prélèvement', r2(denom), 'salaires et pensions imposables avant 10 %, bénéfices, gérants après 10 %, foncier, meublés');
    et('Taux du foyer', taux, `${eur(irPAS)} / ${eur(denom)}, arrondi au dixième`);

    // Taux individualisé (couple) : estimation selon l'art. 204 M
    let individualise = null;
    if (couple && denom > 0) {
      const netI = { d1: M.d1.net + M.d1.independants, d2: M.d2.net + M.d2.independants };
      const low = netI.d1 <= netI.d2 ? 'd1' : 'd2', high = low === 'd1' ? 'd2' : 'd1';
      const communsNet = communsCat + M.pac.net + M.pac.independants;
      const communsBrut = communsCat + M.pac.ras + M.pac.independants;
      const rniI = netPAS > 0 ? pos(r0.rni) * partPAS * (netI[low] + communsNet / 2) / netPAS : 0;
      const partsI = { total: r.parts.total / 2, reference: 1, couple: false, T: false, L: false, veufAvecCharge: false, demiInvalidite: 0, Gn: 0, Rn: 0, In: 0 };
      const brutQ = quotient(rniI, partsI, P).brut;
      const domI = (P.refactionDOM || {})[d.foyer && d.foyer.zone];
      const brutI = domI ? brutQ - Math.min(domI.plafond, domI.taux * brutQ) : brutQ;
      const dc = P.decote.seul;
      const decI = brutI > 0 && brutI < dc.seuil ? Math.min(brutI, Math.max(0, dc.forfait - P.decote.taux * brutI)) : 0;
      const impI = Math.max(0, brutI - decI);
      const denomI = baseK(low) + communsBrut / 2;
      const tLow = denomI > 0 ? arr(Math.min(tauxBrut, impI / denomI)) : 0;
      const resteBase = denom - denomI;
      const tHigh = resteBase > 0 ? arr(Math.max(0, irPAS - tLow * denomI) / resteBase) : 0;
      individualise = { [low]: tLow, [high]: tHigh, bas: low };
      et(`Taux individualisé, déclarant ${low === 'd1' ? 1 : 2} (revenus les plus bas)`, tLow, 'impôt calculé comme s\'il était seul avec la moitié des parts et des revenus communs');
      et(`Taux individualisé, déclarant ${high === 'd1' ? 1 : 2}`, tHigh, 'le reste de l\'impôt du foyer sur ses revenus');
      al('info', 'Taux individualisé (estimation) : le total payé par le foyer ne change pas, seule la répartition entre vous deux change. L\'option se demande dans « Gérer mon prélèvement à la source » sur impots.gouv.');
    }

    // Retenues, acomptes
    const mensuel = {};
    ['d1', 'd2', 'pac'].forEach(k => { mensuel[k] = Math.round(taux * M[k].ras / 12); });
    mensuel.total = mensuel.d1 + mensuel.d2 + mensuel.pac;
    const indep = M.d1.independants + M.d2.independants + M.pac.independants;
    const acompte = Math.round(taux * Math.max(0, indep + communsCat) / 12);
    const ps = P.ps || {};
    const acomptePS = Math.round((fo * (ps.foncier || 0) + me * (ps.meuble || 0) + bn * (ps.bncNonPro || 0)) / 12);
    if (mensuel.total) et('Retenue à la source par mois', mensuel.total, 'taux du foyer × salaires et pensions / 12');
    if (acompte) et('Acompte d\'impôt par mois', acompte, 'taux du foyer × bénéfices, rémunérations de gérant et revenus fonciers / 12');
    if (acomptePS) et('Acompte de prélèvements sociaux par mois', acomptePS, 'foncier, meublés, BNC non professionnels');

    // Taux non personnalisé (grille neutre)
    const zone = d.foyer && d.foyer.zone;
    const grille = (PP.grilleNeutreDOM && PP.grilleNeutreDOM[zone]) || PP.grilleNeutre || [];
    const tauxGrille = base => { for (const g of grille) if (g.a == null || base < g.a) return g.taux; return 0; };
    const neutre = {};
    ['d1', 'd2'].forEach(k => {
      if (M[k].ras <= 0) return;
      const base = M[k].ras / 12, tg = tauxGrille(base);
      neutre[k] = { base: r2(base), taux: tg, mensuel: Math.round(tg * base) };
      const tPerso = individualise ? individualise[k] : taux;
      if (tPerso > tg) {
        const comp = Math.round((tPerso - tg) * base);
        al('info', `Déclarant ${k === 'd1' ? 1 : 2} : le taux non personnalisé (grille) serait de ${pct(tg)}, mais en le choisissant tu verses chaque mois à l'administration la différence, environ ${eur(comp)}. Tu ne paies pas moins, tu caches seulement ton taux à l'employeur.`);
      }
    });

    // Solde de l'année
    const preleve = pos(d.pas && d.pas.preleve), avanceRecue = pos(d.pas && d.pas.avanceRecue);
    const solde = Math.round(r.impot.net - pb.vlImpot - preleve + avanceRecue);
    if (preleve || avanceRecue) et('Solde', solde, 'impôt net (hors versement libératoire) - prélevé + avance reçue en janvier');

    const anN = +an;
    al('info', `Taux calculé sur tes revenus ${an} : il s'applique de septembre ${anN + 1} à août ${anN + 2}. Le vrai taux est sur ton avis d'impôt, celui-ci est une estimation.`);
    if (solde < 0) al('info', 'Trop prélevé : le remboursement arrive en principe fin juillet.');
    else if (solde > (PP.soldeEnQuatreFois || 300)) al('info', `Solde de plus de ${eur(PP.soldeEnQuatreFois || 300)} : prélevé en 4 fois, de septembre à décembre (à vérifier sur ton avis).`);
    else if (solde > 0) al('info', 'Solde prélevé en une fois fin septembre (à vérifier sur ton avis).');
    if (acomptePS) al('info', 'Les prélèvements sociaux sur les revenus fonciers, les meublés et les BNC non professionnels sont aussi payés par acomptes mensuels.');
    if (pb.versementLiberatoire > 0) al('info', 'Versement libératoire : ces revenus ne sont pas dans le prélèvement à la source, l\'impôt est déjà payé avec tes cotisations URSSAF.');
    if (pb.exceptionnels > 0) al('info', 'Revenus exceptionnels : exclus du taux, ils sont réglés avec le solde de l\'année suivante.');
    if (pos(pb.horsPas) > 0) al('info', 'Sortie de PER en capital et actions gratuites : pas de prélèvement à la source sur ces revenus, l\'impôt correspondant arrive avec le solde de l\'année suivante.');
    if (pos(pb.capitauxBareme) > 0) al('info', 'Revenus du capital : pas de prélèvement à la source, la banque retient déjà l\'acompte de 12,8 % (case 2CK).');
    const rfrPart = r.parts.total > 0 ? r.rfr / r.parts.total : 0;
    if (taux === 0 && PP.seuilTauxNul && rfrPart < PP.seuilTauxNul) al('info', `Taux nul : si tu n'as pas été imposé les deux dernières années et que ton revenu fiscal de référence par part reste sous ${eur(PP.seuilTauxNul)}, ton employeur n'applique pas la grille par défaut (seuil à vérifier).`);
    if (PP.grilleAverifier) al('attention', `Grille du taux non personnalisé reprise de l'année précédente : celle qui s'appliquera aux revenus ${an} n'est pas encore publiée.`);

    return { taux, individualise, mensuel, acompte, acomptePS, neutre, preleve, avanceRecue, solde, etapes, alertes };
  }

  /* ------------------------------------------------------------------ */
  /* IFI                                                                 */
  /* ------------------------------------------------------------------ */
  function ifiVide() {
    return {
      residencePrincipale: 0, autresImmeubles: 0, nuePropriete: 0, partsSciScpi: 0, ucImmobilieres: 0, boisForetsGfa: 0,
      dettesRP: 0, autresDettes: 0, taxesFoncieres: 0, integrerIfiAuPassif: false, dons: 0, revenusPlafonnement: 0, irPlafonnement: 0
    };
  }

  function ifi(src) {
    const x = ifiVide();
    src = src || {};
    for (const k of Object.keys(x)) x[k] = typeof x[k] === 'boolean' ? vrai(src[k]) : pos(src[k]);
    const I = F.IFI, etapes = [], alertes = [];
    const et = (libelle, valeur, formule) => etapes.push({ libelle, valeur, formule: formule || '' });
    const rp = x.residencePrincipale * (1 - I.abattementRP), bois = x.boisForetsGfa * (1 - I.exonerationForets);
    const actif = rp + x.autresImmeubles + x.nuePropriete + x.partsSciScpi + x.ucImmobilieres + bois;
    let passif = x.dettesRP + x.autresDettes + x.taxesFoncieres;
    if (x.residencePrincipale) et('Résidence principale après abattement de 30 %', r2(rp), `${eur(x.residencePrincipale)} × 70 %`);
    if (x.boisForetsGfa) et('Bois, forêts, GFA après exonération de 75 %', r2(bois), `${eur(x.boisForetsGfa)} × 25 %`);
    et('Actif immobilier taxable', r2(actif), '');
    et('Passif déductible', r2(passif), 'emprunts + taxes foncières');
    const tranchesDe = net => I.bareme.map(t => {
      const b = Math.max(0, Math.min(net, t.a == null ? Infinity : t.a) - t.de);
      return { de: t.de, a: t.a, taux: t.taux, base: r2(b), montant: r2(b * t.taux) };
    });
    const calc = net => {
      const tr = tranchesDe(net);
      if (net < I.seuil) return { brut: 0, decote: 0, ifi: 0, tranches: tr };
      const brut = somme(tr.map(t => t.base * t.taux));
      const dec = net < I.decote.plafond ? Math.min(brut, Math.max(0, I.decote.forfait - I.decote.taux * net)) : 0;
      return { brut, decote: dec, ifi: brut - dec, tranches: tr };
    };
    let net = actif - passif, r = calc(net);
    if (x.integrerIfiAuPassif && r.ifi > 0) {
      const theo = Math.round(r.ifi);
      et('IFI théorique ajouté au passif', theo, 'hypothèse du cas du groupe (case 9GH)');
      passif += theo; net = actif - passif; r = calc(net);
      alertes.push({ niveau: 'attention', texte: 'IFI théorique ajouté au passif : hypothèse retenue par le groupe, à confirmer avec la correction du cours.' });
    }
    et('Patrimoine net taxable', r2(net), '');
    if (r.brut) et('IFI selon le barème', r2(r.brut), '');
    if (r.decote) et('Décote', r2(-r.decote), `${eur(I.decote.forfait)} - 1,25 % × patrimoine net`);
    let apresPlaf = r.ifi, plafonnement = 0;
    if (x.revenusPlafonnement > 0 && r.ifi > 0) {
      const lim = I.plafonnement * x.revenusPlafonnement, exc = x.irPlafonnement + r.ifi - lim;
      if (exc > 0) { plafonnement = Math.min(exc, r.ifi); apresPlaf -= plafonnement; et('Plafonnement à 75 % des revenus', r2(-plafonnement), `IR + IFI ${eur(x.irPlafonnement + r.ifi)} pour une limite de ${eur(lim)}`); }
      else et('Plafonnement à 75 % des revenus', 0, `IR + IFI ${eur(x.irPlafonnement + r.ifi)} sous la limite de ${eur(lim)}`);
      alertes.push({ niveau: 'info', texte: 'Plafonnement : revenus de l\'année précédente, y compris certains revenus exonérés (prise en compte des intérêts du Livret A à vérifier).' });
    }
    const redDons = Math.min(I.dons.taux * x.dons, I.dons.plafond, apresPlaf);
    if (x.dons) {
      et('Réduction pour dons (75 %, plafond 50 000 €)', r2(-redDons), `${eur(x.dons)} × 75 %`);
      if (I.dons.taux * x.dons > apresPlaf + 0.5) alertes.push({ niveau: 'info', texte: `Dons IFI : ${eur(I.dons.taux * x.dons - redDons)} de réduction sans emploi. Un don de ${eur(Math.ceil(apresPlaf / I.dons.taux))} suffit à annuler l'IFI.` });
      alertes.push({ niveau: 'info', texte: 'Un même don ne peut pas servir à la fois pour l\'IR et pour l\'IFI.' });
    }
    const ifiNet = Math.max(0, Math.round(apresPlaf - redDons));
    et('IFI à payer', ifiNet, '');
    if (r.ifi > 0) alertes.push({ niveau: 'info', texte: 'Ordre retenu : barème, décote, plafonnement, réduction pour dons (à vérifier).' });
    if (x.dettesRP) alertes.push({ niveau: 'info', texte: 'Dette de la résidence principale déduite à 100 % (copie du groupe ; une première version la limitait à 70 %, à confirmer).' });
    return {
      actif: r2(actif), passif: r2(passif), patrimoineNet: r2(net), imposable: net >= I.seuil,
      ifiBrut: r2(r.brut), decote: r2(r.decote), plafonnement: r2(plafonnement), reductionDons: r2(redDons), ifiNet,
      tranches: r.tranches, etapes, alertes
    };
  }

  return {
    annees, dossierVide, normaliser, calculer, pistes, ifi, ifiVide, nichesAn, plusValueImmo, rattachement, autresAnnees, pas,
    _interne: { bareme, calcParts, quotient, params }
  };
});
