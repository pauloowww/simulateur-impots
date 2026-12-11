/*
 * Paramètres fiscaux du simulateur d'impôt sur le revenu (estimation, pas un avis d'imposition).
 * Revenus 2025 : LF 2026 (loi n° 2026-103 du 19/02/2026), statut « vote ».
 * Revenus 2026 : PLF 2027 (texte n° 3210), statut « projet » tant que la loi n'est pas promulguée.
 * Sources : notice 2041, brochure pratique IR 2026, BOFiP, service-public.fr,
 * cours de techniques fiscales patrimoniales, recherches du 04/12/2026.
 * Aucun montant n'est inventé : ce qui n'est pas confirmé porte la mention « à vérifier ».
 */
(function (root, factory) {
  const F = factory();
  if (typeof module === 'object' && module.exports) module.exports = F;
  else root.FISC = F;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const CATEGORIES = [
    { id: 'famille', nom: 'Famille et enfants' },
    { id: 'emploi-domicile', nom: 'Emploi à domicile' },
    { id: 'dons', nom: 'Dons' },
    { id: 'retraite', nom: 'Versements PER' },
    { id: 'immobilier', nom: 'Immobilier locatif' },
    { id: 'entreprises', nom: 'Investissement dans les entreprises' },
    { id: 'outre-mer', nom: 'Outre-mer' },
    { id: 'forets-patrimoine', nom: 'Forêts et patrimoine' },
    { id: 'dependance-sante', nom: 'Dépendance et santé' },
    { id: 'logement-energie', nom: 'Logement et énergie' },
    { id: 'divers', nom: 'Divers' }
  ];

  /* ------------------------------------------------------------------ */
  /* Paramètres par année de revenus                                     */
  /* ------------------------------------------------------------------ */
  const P2025 = {
    annee: '2025',
    libelle: 'Revenus 2025, déclarés au printemps 2026',
    statut: 'vote',
    loi: 'LF 2026, loi n° 2026-103 du 19/02/2026',
    bareme: [
      { de: 0, a: 11600, taux: 0 },
      { de: 11600, a: 29579, taux: 0.11 },
      { de: 29579, a: 84577, taux: 0.30 },
      { de: 84577, a: 181917, taux: 0.41 },
      { de: 181917, a: null, taux: 0.45 }
    ],
    qf: { demiPart: 1807, parentIsole: 4262, caseL: 1079, veuf: 2011, invalidite: 1801 },
    decote: { seul: { forfait: 897, seuil: 1982 }, couple: { forfait: 1483, seuil: 3277 }, taux: 0.4525 },
    // Réfaction outre-mer (art. 197 I 3 CGI, BOI-IR-LIQ-20-30-10) : sur l'impôt après plafonnement du quotient familial,
    // avant décote. Domicile fiscal au 31/12. Montants fixes depuis la LF 2015 (non indexés).
    refactionDOM: {
      gmr: { taux: 0.30, plafond: 2450, libelle: 'Guadeloupe, Martinique, La Réunion' },
      guyaneMayotte: { taux: 0.40, plafond: 4050, libelle: 'Guyane, Mayotte' }
    },
    recouvrement: { seuilAvantCredits: 61, seuilNet: 12, seuilRestitution: 8 },
    salaires: { taux: 0.10, min: 509, max: 14555 },
    pensions: { taux: 0.10, min: 454, max: 4439 },
    exon: { apprenti: 21622, etudiant: 5405, heuresSup: 7500 },
    micro: {
      vente: 0.71, services: 0.50, bnc: 0.34, meubleClasse: 0.50, meubleNonClasse: 0.30, min: 305,
      seuils: { vente: 188700, services: 77700, bnc: 77700, meubleClasse: 77700, meubleNonClasse: 15000 },
      vl: { vente: 0.01, services: 0.017, bnc: 0.022 }
    },
    foncier: { microSeuil: 15000, microAbattement: 0.30, deficitMax: 10700, deficitMaxRenov: 21400 },
    csgDeductible: 0.068,
    pensionEnfantMajeur: 6855,
    accueil75: 4075,
    // Hébergement d'un enfant majeur sans pension en argent : forfait par enfant hébergé, égal au montant d'accueil d'une personne de plus de 75 ans
    // (BOI-IR-BASE-20-30-20-20 § 210, renvoi à BOI-IR-BASE-20-60-30 § 80).
    forfaitHebergementEnfant: 4075,
    rattacheMarie: 6855,
    ageInvalide: { seuil1: 17670, abatt1: 2822, seuil2: 28430, abatt2: 1411 },
    // Report des plafonds non utilisés des 3 années précédentes : minimum de chaque année (10 % du PASS N-1).
    // PASS 2021 et 2022 : 41 136 € ; 2023 : 43 992 € ; 2024 : 46 368 €. Notice 2041, épargne retraite.
    per: { taux: 0.10, min: 4637, max: 37094, report: [{ an: 2022, min: 4114 }, { an: 2023, min: 4114 }, { an: 2024, min: 4399 }] },
    pfu: 0.128,
    // PASS de l'année des revenus : plafond du PER des indépendants (6OS), 10 % du bénéfice jusqu'à 8 PASS + 15 % entre 1 et 8 PASS, minimum 10 % du PASS
    pass: 47100,
    // Actions gratuites (décision depuis le 31/12/2016) : abattement de 50 % jusqu'à 300 000 € de gain par an (1TZ, 1WZ) ;
    // au-delà (1TT, 1UT), salaires avec prélèvements sociaux d'activité (9,7 %) et contribution salariale de 10 %. Brochure IR 2026, p. 111.
    aga: { abatt: 0.5, seuil: 300000, contribSalariale: 0.10, psActivite: 0.097 },
    // BSPCE : 19 % (souscrits avant 2018, 3SJ), 30 % (activité depuis moins de 3 ans, 3SK), sinon 12,8 % (3TJ, 3PC)
    bspce: { taux30: 0.30, taux19: 0.19 },
    // Abattement fixe des dirigeants de PME partant à la retraite (art. 150-0 D ter, 3VA)
    pvDirigeantAbattFixe: 500000,
    // Meublé non professionnel : revenu du patrimoine au taux général de 18,6 % (F2329) ; seuls fonciers et plus-values immobilières restent à 17,2 %.
    ps: { dividendes: 0.172, interets: 0.172, plusValues: 0.186, crypto: 0.186, assuranceVie: 0.172, foncier: 0.172, meuble: 0.186, bncNonPro: 0.186 },
    assuranceVie: { abattSeul: 4600, abattCouple: 9200, taux: 0.075, tauxSup: 0.128 },
    abattementDividendes: 0.40,
    cryptoSeuilCessions: 305,
    cehr: { seul: [[250000, 0.03], [500000, 0.04]], couple: [[500000, 0.03], [1000000, 0.04]] },
    cdhr: { taux: 0.20, seuilSeul: 250000, seuilCouple: 500000, majCouple: 12500, majPac: 1500 },
    plafonnementGlobal: { base: 10000, outreMer: 18000 },
    scolarite: { college: 61, lycee: 153, superieur: 183 },
    garde: { parEnfant: 3500 },
    domicile: { base: 12000, majoration: 1500, max: 15000, base1reAnnee: 15000, max1reAnnee: 18000, invalidite: 20000 },
    renteSurvie: { base: 1525, parPac: 300 },
    autonomie: { seul: 5000, couple: 10000, parPac: 400 },
    syndicats: { tauxRevenus: 0.01 },
    dons: { limiteRevenu: 0.20, partisParPersonne: 7500, partisParFoyer: 15000 },
    pmePlafond: { seul: 50000, couple: 100000 },
    jeiCumul: 50000,
    soficaTaux: 0.25, soficaMax: 18000,
    avance: { taux: 0.60, seuil: 8 },
    // Prélèvement à la source. Grille du taux neutre : BOI-BAREME-000037, métropole, en vigueur depuis le 01/05/2026,
    // base mensuelle, borne haute exclue (« inférieure à »).
    pas: {
      grilleNeutre: [
        { a: 1635, taux: 0 }, { a: 1698, taux: 0.005 }, { a: 1807, taux: 0.013 }, { a: 1928, taux: 0.021 },
        { a: 2060, taux: 0.029 }, { a: 2170, taux: 0.035 }, { a: 2315, taux: 0.041 }, { a: 2738, taux: 0.053 },
        { a: 3135, taux: 0.075 }, { a: 3571, taux: 0.099 }, { a: 4019, taux: 0.119 }, { a: 4690, taux: 0.138 },
        { a: 5624, taux: 0.158 }, { a: 7037, taux: 0.179 }, { a: 8789, taux: 0.20 }, { a: 12200, taux: 0.24 },
        { a: 16523, taux: 0.28 }, { a: 25937, taux: 0.33 }, { a: 55558, taux: 0.38 }, { a: null, taux: 0.43 }
      ],
      // Mêmes taux, bornes propres à l'outre-mer (BOI-BAREME-000037-20260407, § 10 et 20)
      grilleNeutreDOM: {
        gmr: [
          { a: 1875, taux: 0 }, { a: 1989, taux: 0.005 }, { a: 2191, taux: 0.013 }, { a: 2392, taux: 0.021 },
          { a: 2642, taux: 0.029 }, { a: 2786, taux: 0.035 }, { a: 2881, taux: 0.041 }, { a: 3170, taux: 0.053 },
          { a: 3920, taux: 0.075 }, { a: 5016, taux: 0.099 }, { a: 5697, taux: 0.119 }, { a: 6599, taux: 0.138 },
          { a: 7907, taux: 0.158 }, { a: 8789, taux: 0.179 }, { a: 9989, taux: 0.20 }, { a: 13738, taux: 0.24 },
          { a: 18253, taux: 0.28 }, { a: 27858, taux: 0.33 }, { a: 60893, taux: 0.38 }, { a: null, taux: 0.43 }
        ],
        guyaneMayotte: [
          { a: 2008, taux: 0 }, { a: 2170, taux: 0.005 }, { a: 2420, taux: 0.013 }, { a: 2728, taux: 0.021 },
          { a: 2833, taux: 0.029 }, { a: 2930, taux: 0.035 }, { a: 3026, taux: 0.041 }, { a: 3362, taux: 0.053 },
          { a: 4639, taux: 0.075 }, { a: 6005, taux: 0.099 }, { a: 6772, taux: 0.119 }, { a: 7858, taux: 0.138 },
          { a: 8644, taux: 0.158 }, { a: 9577, taux: 0.179 }, { a: 11115, taux: 0.20 }, { a: 14953, taux: 0.24 },
          { a: 19020, taux: 0.28 }, { a: 30482, taux: 0.33 }, { a: 64341, taux: 0.38 }, { a: null, taux: 0.43 }
        ]
      },
      seuilTauxNul: 29574, // RFR par part, valeur relevée pour le 01/09/2026 (29 310 € avant), à vérifier
      soldeEnQuatreFois: 300,
      grilleAverifier: false
    },
    // Plus-value immobilière (art. 150 U à 150 VH et 1609 nonies G CGI), F10864.
    pvImmo: {
      tauxIR: 0.19, tauxPS: 0.172, seuilExoneration: 15000,
      forfaitAcquisition: 0.075, forfaitTravaux: 0.15, forfaitTravauxAnsMin: 5,
      exoIRAns: 22, exoPSAns: 30,
      abattIR: [{ de: 6, a: 21, taux: 0.06 }, { de: 22, a: 22, taux: 0.04 }],
      abattPS: [{ de: 6, a: 21, taux: 0.0165 }, { de: 22, a: 22, taux: 0.016 }, { de: 23, a: 30, taux: 0.09 }],
      surtaxe: {
        seuil: 50000,
        tranches: [
          { de: 50000, a: 60000, taux: 0.02, lissage: { borne: 60000, coef: 1 / 20 } },
          { de: 60000, a: 100000, taux: 0.02 },
          { de: 100000, a: 110000, taux: 0.03, lissage: { borne: 110000, coef: 1 / 10 } },
          { de: 110000, a: 150000, taux: 0.03 },
          { de: 150000, a: 160000, taux: 0.04, lissage: { borne: 160000, coef: 15 / 100 } },
          { de: 160000, a: 200000, taux: 0.04 },
          { de: 200000, a: 210000, taux: 0.05, lissage: { borne: 210000, coef: 20 / 100 } },
          { de: 210000, a: 250000, taux: 0.05 },
          { de: 250000, a: 260000, taux: 0.06, lissage: { borne: 260000, coef: 25 / 100 } },
          { de: 260000, a: null, taux: 0.06 }
        ]
      },
      // Taux, seuil de 15 000 €, forfaits et abattements relus sur F10864. Lissage de la surtaxe (art. 1609 nonies G) non relu.
      aVerifier: 'Surtaxe sur les plus-values de plus de 50 000 € : formules de lissage reprises de l\'article 1609 nonies G, à vérifier.'
    },
    lmnp: { reportAns: 10 },
    avertissements: []
  };

  const P2026 = JSON.parse(JSON.stringify(P2025));
  Object.assign(P2026, {
    annee: '2026',
    libelle: 'Revenus 2026, déclarés au printemps 2027',
    statut: 'projet',
    loi: 'PLF 2027, texte n° 3210 déposé le 01/10/2026, non promulgué',
    bareme: [
      { de: 0, a: 11844, taux: 0 },
      { de: 11844, a: 30200, taux: 0.11 },
      { de: 30200, a: 86353, taux: 0.30 },
      { de: 86353, a: 185737, taux: 0.41 },
      { de: 185737, a: null, taux: 0.45 }
    ],
    // Plafonds du QF autres que la demi-part : projection 2025 × 1,02103 (estimation, à vérifier)
    qf: { demiPart: 1845, parentIsole: 4352, caseL: 1102, veuf: 2053, invalidite: 1839 },
    decote: { seul: { forfait: 915, seuil: 2022 }, couple: { forfait: 1513, seuil: 3344 }, taux: 0.4525 },
    salaires: { taux: 0.10, min: 520, max: 14861 },
    // Plafond pensions : 4 532 si l'article 3 du PLF tombe, 3 000 s'il est adopté (alerte)
    pensions: { taux: 0.10, min: 464, max: 4532, maxSiPlf: 3000 },
    pensionEnfantMajeur: 6999,
    accueil75: 4161,
    rattacheMarie: 6999,
    ageInvalide: { seuil1: 18042, abatt1: 2881, seuil2: 29028, abatt2: 1441 },
    // Versements 2026 : plafond non utilisé des années 2023, 2024, 2025 (notice 2041 revenus 2025).
    // La LF 2026 porte le report à 5 ans : effet sur les plafonds 2021 et 2022 à vérifier.
    per: { taux: 0.10, min: 4710, max: 37680, report: [{ an: 2023, min: 4114 }, { an: 2024, min: 4399 }, { an: 2025, min: 4637 }] },
    pass: 48060, // PASS 2026, à vérifier
    ps: { dividendes: 0.186, interets: 0.186, plusValues: 0.186, crypto: 0.186, assuranceVie: 0.172, foncier: 0.172, meuble: 0.186, bncNonPro: 0.186 },
    forfaitHebergementEnfant: 4161 // projection + 2,1 %, à vérifier
  });
  P2026.pas.grilleAverifier = true; // grille du taux neutre 2027 pas encore publiée
  P2026.micro.seuils = { vente: 203100, services: 83600, bnc: 83600, meubleClasse: 83600, meubleNonClasse: 15000 };
  P2026.avertissements = [
    'Projet de loi de finances 2027 : texte en discussion (Sénat, vote d\'ensemble le 09/12, puis CMP). Barème et seuils peuvent encore changer ; en 2025, l\'échec de la CMP avait conduit à une loi spéciale et à des mesures rétroactives.',
    'Seuils indexés (abattements de 10 %, plafonds du quotient familial, personnes âgées, accueil > 75 ans) : projection à + 2,1 %, à vérifier quand la loi sera publiée. Les exonérations apprenti et job étudiant, liées au SMIC, restent aux montants 2025 en attendant.'
  ];

  /* ------------------------------------------------------------------ */
  /* IFI (identique en 2026 et 2027 sauf vote contraire)                  */
  /* ------------------------------------------------------------------ */
  const IFI = {
    bareme: [
      { de: 0, a: 800000, taux: 0 },
      { de: 800000, a: 1300000, taux: 0.005 },
      { de: 1300000, a: 2570000, taux: 0.007 },
      { de: 2570000, a: 5000000, taux: 0.01 },
      { de: 5000000, a: 10000000, taux: 0.0125 },
      { de: 10000000, a: null, taux: 0.015 }
    ],
    seuil: 1300000,
    decote: { plafond: 1400000, forfait: 17500, taux: 0.0125 },
    abattementRP: 0.30,
    exonerationForets: 0.75,
    dons: { taux: 0.75, plafond: 50000 },
    plafonnement: 0.75
  };

  /* ------------------------------------------------------------------ */
  /* Niches : réductions, crédits et déductions pilotées par un curseur  */
  /* calc : gestionnaire particulier dans moteur.js, sinon générique     */
  /* plafond : sur la base (nombre, {seul, couple}) ; plafondAvantage : sur l'avantage */
  /* mode 'reduction' : la saisie est directement la réduction annuelle  */
  /* rang : ordre d'imputation des réductions (notice 2041 § 9.11 puis autres) */
  /* ------------------------------------------------------------------ */
  const B26 = 'Brochure pratique IR 2026';
  const N2041 = 'Notice 2041, fiche de calcul';
  const NICHES = [
    /* ---------- Famille ---------- */
    {
      id: 'garde', nom: 'Frais de garde des enfants de moins de 6 ans', categorie: 'famille',
      type: 'credit', remboursable: true, taux: 0.50, cases: ['7GA', '7GB', '7GC'], plafonnement: '10k', avance60: true,
      calc: 'garde', saisie: { libelle: 'Frais de garde payés hors du domicile, aides déduites', min: 0, max: 10500, pas: 50 },
      plafondTexte: '3 500 € par enfant né à partir de 2019 pour les revenus 2025 (1 750 € en résidence alternée), soit 1 750 € de crédit.',
      aide: 'Crèche, assistante maternelle agréée, garderie : 50 % des frais nets du CMG et des aides employeur. Crédit remboursable, versé même sans impôt. Le nombre d\'enfants se règle dans Foyer, « Enfants de moins de 6 ans ».',
      cours: 'Fichier 07, crédits d\'impôt famille.', source: B26 + ', art. 200 quater B CGI', statut2026: 'inchangé'
    },
    {
      id: 'prestationCompensatoire', nom: 'Prestation compensatoire versée en capital', categorie: 'famille',
      type: 'reduction', taux: 0.25, cases: ['7WN', '7WO', '7WM', '7WP'], plafonnement: 'hors', rang: 3,
      plafond: 30500, saisie: { libelle: 'Capital versé dans les 12 mois du jugement', min: 0, max: 40000, pas: 100 },
      plafondTexte: '30 500 € de versements, soit 7 625 € de réduction.',
      aide: 'Capital (somme d\'argent ou bien) versé dans les 12 mois du jugement de divorce. Le versement étalé sur plus de 12 mois relève de la déduction de pension (6GU), pas de cette réduction.',
      cours: 'Fichier 07 : le cours parle d\'abattement, c\'est en réalité une réduction de 25 %.', source: B26 + ', art. 199 octodecies CGI', statut2026: 'inchangé'
    },
    {
      id: 'pensionEnfantMajeur', nom: 'Pension alimentaire à un enfant majeur', categorie: 'famille',
      type: 'deduction', cases: ['6EL', '6EM'], plafonnement: 'hors', calc: 'pensionEnfant',
      saisie: { libelle: 'Pension versée (total des enfants majeurs non rattachés)', min: 0, max: 14000, pas: 50 },
      plafondTexte: '6 855 € par enfant majeur non rattaché pour 2025 (6 999 € annoncés pour 2026). Le plafond est calculé pour un enfant tant que le nombre d\'enfants majeurs n\'est pas indiqué dans Foyer.',
      aide: 'Déduction du revenu global. Comparer avec le rattachement (demi-part ou abattement pour un enfant marié) : le simulateur le fait dans les pistes. Au-delà de 6 855 € par enfant, la part en trop n\'est pas déductible.',
      cours: 'Fichier 06, charges déductibles.', source: B26 + ', art. 156 II 2° CGI', statut2026: 'Plafond porté à 6 999 € (projet, confirmé au Sénat).'
    },
    {
      id: 'pensionAutres', nom: 'Autres pensions alimentaires (ascendants, ex-conjoint)', categorie: 'famille',
      type: 'deduction', cases: ['6GU', '6GP'], plafonnement: 'hors', calc: 'deductionLibre',
      saisie: { libelle: 'Pensions versées', min: 0, max: 30000, pas: 50 },
      plafondTexte: 'Pas de plafond fixe : la pension doit correspondre aux besoins du bénéficiaire et aux ressources de celui qui la verse.',
      aide: 'Pension versée à un parent dans le besoin, à un enfant mineur non compté à charge (résidence chez l\'autre parent) ou à un ex-conjoint sur décision de justice. Imposable chez celui qui la reçoit.',
      cours: 'Fichier 06.', source: B26 + ', art. 156 II 2° CGI', statut2026: 'inchangé'
    },

    /* ---------- Emploi à domicile ---------- */
    {
      id: 'emploiDomicile', nom: 'Emploi d\'un salarié à domicile', categorie: 'emploi-domicile',
      type: 'credit', remboursable: true, taux: 0.50, cases: ['7DB'], plafonnement: '10k', avance60: true,
      calc: 'domicile', saisie: { libelle: 'Dépenses de l\'année, aides et avance immédiate déduites', min: 0, max: 20000, pas: 50 },
      plafondTexte: '12 000 € + 1 500 € par enfant à charge (750 € en alterné) ou par membre du foyer de plus de 65 ans, dans la limite de 15 000 € ; 15 000 € à 18 000 € la première année d\'emploi (7DQ) ; 20 000 € en cas d\'invalidité (7DG). Sous-plafonds : jardinage 5 000 €, petit bricolage 500 €, assistance informatique 3 000 €.',
      aide: 'Ménage, jardinage, soutien scolaire, garde à domicile, assistance aux personnes âgées. Crédit remboursable. Les options « première année » et « invalidité » se cochent dans Revenus, Charges et plafonds.',
      cours: 'Fichier 07 : le plafond est par foyer, pas « 12 000 € pour un couple ».', source: B26 + ', art. 199 sexdecies CGI', statut2026: 'inchangé'
    },

    /* ---------- Dons ---------- */
    {
      id: 'donsColuche', nom: 'Dons aux organismes d\'aide aux personnes en difficulté (Coluche)', categorie: 'dons',
      type: 'reduction', taux: 0.75, cases: ['7UD'], plafonnement: 'hors', avance60: true, rang: 1,
      calc: 'coluche', plafond: 1000, saisie: { libelle: 'Dons versés jusqu\'au 13/10/2025', min: 0, max: 3000, pas: 10 },
      plafondTexte: '1 000 € pour les dons jusqu\'au 13/10/2025 ; 2 000 € au total si des dons ont été faits à partir du 14/10/2025 (7UQ). L\'excédent passe dans les dons à 66 %.',
      aide: 'Restos du cœur, Secours populaire, Croix-Rouge (aide alimentaire, logement, soins) et victimes de violences domestiques. 75 % jusqu\'au plafond, puis 66 % dans la limite de 20 % du revenu imposable.',
      cours: 'Fichier 07 : le cours n\'a pas encore le plafond de 2 000 €.', source: B26 + ', art. 200 1 ter CGI', annees: ['2025']
    },
    {
      id: 'donsColucheFin2025', nom: 'Dons Coluche versés à partir du 14/10/2025', categorie: 'dons',
      type: 'reduction', taux: 0.75, cases: ['7UQ'], plafonnement: 'hors', avance60: true, rang: 1,
      calc: 'coluche', plafondCumul: 2000, saisie: { libelle: 'Dons versés du 14/10 au 31/12/2025', min: 0, max: 3000, pas: 10 },
      plafondTexte: 'Plafond porté à 2 000 € pour l\'ensemble des dons 7UD et 7UQ de l\'année.',
      aide: 'La LF 2026 relève le plafond à 2 000 € pour les dons versés à partir du 14/10/2025.',
      source: B26 + ', nouveautés p. 45', annees: ['2025']
    },
    {
      id: 'donsColuche', nom: 'Dons aux organismes d\'aide aux personnes en difficulté (Coluche)', categorie: 'dons',
      type: 'reduction', taux: 0.75, cases: ['7UD'], plafonnement: 'hors', avance60: true, rang: 1,
      calc: 'coluche', plafond: 2000, saisie: { libelle: 'Dons versés en 2026', min: 0, max: 3000, pas: 10 },
      plafondTexte: '2 000 € pour toute l\'année. L\'excédent passe dans les dons à 66 %.',
      aide: 'Restos du cœur, Secours populaire, Croix-Rouge et victimes de violences domestiques.',
      source: B26 + ', nouveautés p. 45', statut2026: 'Plafond de 2 000 € sur toute l\'année.', annees: ['2026']
    },
    {
      id: 'donsPatrimoineReligieux', nom: 'Dons pour le patrimoine religieux', categorie: 'dons',
      type: 'reduction', taux: 0.75, cases: ['7UJ'], plafonnement: 'hors', avance60: true, rang: 1,
      calc: 'dons75', plafond: 1000, saisie: { libelle: 'Dons versés', min: 0, max: 2000, pas: 10 },
      plafondTexte: '1 000 € à 75 %, l\'excédent passe dans les dons à 66 %.',
      aide: 'Dons à la Fondation du patrimoine pour l\'entretien d\'édifices religieux de communes de moins de 10 000 habitants.',
      source: B26 + ', art. 200 1 sexies CGI', statut2026: 'inchangé'
    },
    {
      id: 'donsChido', nom: 'Dons pour Mayotte (cyclone Chido)', categorie: 'dons',
      type: 'reduction', taux: 0.75, cases: ['7UO'], plafonnement: 'hors', avance60: true, rang: 1,
      calc: 'dons75', plafond: 2000, saisie: { libelle: 'Dons versés du 01/01 au 17/05/2025', min: 0, max: 3000, pas: 10 },
      plafondTexte: '2 000 € à 75 %, l\'excédent passe dans les dons à 66 %.',
      aide: 'Dons pour la reconstruction de Mayotte, versés entre le 01/01 et le 17/05/2025.',
      source: B26, annees: ['2025']
    },
    {
      id: 'donsChambord', nom: 'Dons pour la restauration du château de Chambord', categorie: 'dons',
      type: 'reduction', taux: 0.75, cases: ['à confirmer'], plafonnement: 'hors', avance60: true, rang: 1,
      calc: 'dons75', plafond: 1000, saisie: { libelle: 'Dons versés en 2026', min: 0, max: 2000, pas: 10 },
      plafondTexte: '1 000 € à 75 %, l\'excédent passe dans les dons à 66 %.',
      aide: 'Nouveauté de la LF 2026 pour les dons versés du 01/01 au 31/12/2026. Case de la déclaration 2027 pas encore connue.',
      source: B26 + ', nouveautés p. 46', statut2026: 'Nouveau en 2026.', annees: ['2026']
    },
    {
      id: 'dons66', nom: 'Dons aux œuvres d\'intérêt général/utilité publique/fondations/élections', categorie: 'dons',
      type: 'reduction', taux: 0.66, cases: ['7UF', '7VC'], plafonnement: 'hors', avance60: true, rang: 2,
      calc: 'dons66', saisie: { libelle: 'Dons versés', min: 0, max: 20000, pas: 10 },
      plafondTexte: '20 % du revenu imposable, excédent reportable sur 5 ans (7XS à 7XY).',
      aide: 'Associations reconnues d\'utilité publique, fondations, organismes d\'intérêt général, et dons aux campagnes électorales d\'un candidat (via son mandataire, 4 600 € au plus par élection). Exemple du cours : 800 € de dons donnent 528 € de réduction à 66 %.',
      cours: 'Fichier 07.', source: N2041 + ' § 9.11, art. 200 CGI', statut2026: 'inchangé'
    },
    {
      id: 'donsPartis', nom: 'Dons et cotisations aux partis politiques', categorie: 'dons',
      type: 'reduction', taux: 0.66, cases: ['7UH'], plafonnement: 'hors', avance60: true, rang: 2,
      calc: 'partis', saisie: { libelle: 'Dons et cotisations versés', min: 0, max: 16000, pas: 10 },
      plafondTexte: '7 500 € par personne et 15 000 € par foyer, dans la limite globale de 20 % du revenu imposable avec les autres dons, sans report.',
      aide: 'Dons et cotisations à un parti ou groupement politique. Un don à la campagne d\'un candidat va dans la jauge des œuvres (7UF), pas ici.',
      source: B26 + ', art. 200 3 CGI', statut2026: 'inchangé'
    },

    /* ---------- Retraite ---------- */
    {
      id: 'per1', nom: 'Versements sur un PER, déclarant 1', categorie: 'retraite',
      type: 'deduction', cases: ['6NS', '6RS'], plafonnement: 'hors', calc: 'per', declarant: 'd1',
      saisie: { libelle: 'Versements volontaires de l\'année', min: 0, max: 40000, pas: 100 },
      plafondTexte: '10 % des revenus d\'activité 2024 (entre 4 637 € et 37 094 €) pour les versements 2025, plus le plafond non utilisé des années 2022, 2023 et 2024. Coche la case ci-dessus si tu n\'as rien versé ces trois années, ou saisis ton plafond exact (avis d\'impôt) dans Revenus, Charges et plafonds.',
      aide: 'Déduction du revenu global : le gain dépend de ta tranche marginale. L\'argent est bloqué jusqu\'à la retraite (sauf achat de la résidence principale). À la sortie, le capital correspondant aux versements déduits est imposé au barème.',
      cours: 'Fichier 08, épargne retraite.', source: B26 + ', art. 163 quatervicies CGI',
      statut2026: 'Plafond 4 710 € à 37 680 €, plus aucune déduction à partir de 70 ans, report du plafond non utilisé sur 5 ans.'
    },
    {
      id: 'per2', nom: 'Versements sur un PER, déclarant 2', categorie: 'retraite',
      type: 'deduction', cases: ['6NT', '6RT'], plafonnement: 'hors', calc: 'per', declarant: 'd2',
      saisie: { libelle: 'Versements volontaires de l\'année', min: 0, max: 40000, pas: 100 },
      plafondTexte: 'Même plafond que le déclarant 1, calculé sur ses propres revenus. Mutualisation possible entre conjoints (case 6QR).',
      aide: 'Visible seulement si tu déclares en couple.',
      source: B26, statut2026: 'Comme le déclarant 1.'
    },
    {
      id: 'renteSurvie', nom: 'Contrats de rente-survie et d\'épargne handicap', categorie: 'dependance-sante',
      type: 'reduction', taux: 0.25, cases: ['7GZ'], plafonnement: 'hors', rang: 5,
      calc: 'renteSurvie', saisie: { libelle: 'Primes versées', min: 0, max: 4000, pas: 10 },
      plafondTexte: '1 525 € + 300 € par personne à charge (150 € en alterné).',
      aide: 'Contrat qui verse une rente à un enfant ou un parent handicapé après le décès de l\'assuré, ou contrat d\'épargne handicap.',
      source: N2041 + ', art. 199 septies CGI', statut2026: 'inchangé'
    },

    /* ---------- Immobilier locatif ---------- */
    {
      id: 'pinel', nom: 'Pinel, réduction annuelle en cours', categorie: 'immobilier',
      type: 'reduction', mode: 'reduction', cases: ['7RB', '7RF', '7KM', '7JN', '7JO', '7JV', '7JW', '7JI', '7JJ', '7IA', '7IB', '7KN', '7KO'], plafonnement: '10k', avance60: true, rang: 20,
      saisie: { libelle: 'Réduction de l\'année (prix plafonné × taux ÷ durée)', min: 0, max: 8000, pas: 10 },
      plafondTexte: '300 000 € et 5 500 €/m², deux logements par an. Taux sur 6, 9 ou 12 ans : 12, 18, 21 % (2014-2022), 10,5, 15, 17,5 % (2023), 9, 12, 14 % (2024). Exemple : 200 000 € en 2024 sur 9 ans donnent 200 000 × 12 % ÷ 9 = 2 667 € par an.',
      aide: 'Les acquisitions ont pris fin le 31/12/2024 : seuls les investissements en cours continuent de donner une réduction. Saisis la réduction annuelle qui figure sur ta déclaration.',
      cours: 'Fichier 07 : le cours cite les taux 2023 ; en 2024 ils étaient de 9, 12 et 14 %.', source: B26 + ', art. 199 novovicies CGI', statut2026: 'inchangé (investissements en cours)'
    },
    {
      id: 'denormandie', nom: 'Denormandie (ancien rénové)', categorie: 'immobilier',
      type: 'reduction', taux: 0.12, cases: ['7NM', '7LX'], plafonnement: '10k', avance60: true, rang: 21,
      plafond: 300000, etalement: { annees: 6 },
      saisie: { libelle: 'Prix de revient (achat + travaux d\'au moins 25 %)', min: 0, max: 300000, pas: 1000 },
      plafondTexte: '300 000 € par an. Taux comme le Pinel : 12 % sur 6 ans (2 % par an), 18 % sur 9 ans, 21 % sur 12 ans. Le curseur calcule l\'engagement de 6 ans.',
      aide: 'Logement ancien acheté dans une commune du programme « Action cœur de ville », avec des travaux d\'au moins 25 % du coût total, loué nu à loyer plafonné.',
      cours: 'Fichier 07 : 12, 18, 21 % comme le Pinel historique.', source: B26 + ', art. 199 novovicies CGI', statut2026: 'Prorogé jusqu\'au 31/12/2027.'
    },
    {
      id: 'locAvantages', nom: 'Loc\'Avantages', categorie: 'immobilier',
      type: 'reduction', taux: 0.35, cases: ['7BK', '7BL', '7BM', '7BN', '7BO'], plafonnement: '10k', avance60: true, rang: 22,
      saisie: { libelle: 'Loyers bruts encaissés (convention Anah)', min: 0, max: 30000, pas: 100 },
      plafondTexte: 'Taux selon le niveau de loyer et l\'intermédiation : 15 % (Loc1), 35 % (Loc2), 65 % (Loc3), 20 % ou 40 % avec intermédiation. Le curseur applique 35 %, le cas le plus courant.',
      aide: 'Logement loué à un loyer inférieur au marché après une convention avec l\'Anah. La réduction porte sur les loyers bruts de l\'année.',
      source: B26 + ', art. 199 tricies CGI', statut2026: 'Prorogé jusqu\'au 31/12/2027.'
    },
    {
      id: 'censiBouvard', nom: 'Censi-Bouvard (LMNP en résidence de services)', categorie: 'immobilier',
      type: 'reduction', mode: 'reduction', cases: ['7II', '7IK', '7IL', '7PZ', '7MZ'], plafonnement: '10k', avance60: true, rang: 80, reportable: true,
      saisie: { libelle: 'Réduction annuelle en cours (prix × 11 % ÷ 9)', min: 0, max: 3700, pas: 10 },
      plafondTexte: '11 % du prix dans la limite de 300 000 €, sur 9 ans (3 667 € par an au plus). Fraction non imputée reportable 6 ans.',
      aide: 'Dispositif fermé aux acquisitions depuis 2022 : seules les réductions en cours et les reports subsistent.',
      source: B26 + ', art. 199 sexvicies CGI', statut2026: 'inchangé (réductions en cours)'
    },
    {
      id: 'scellierDuflot', nom: 'Scellier, Duflot : réduction en cours', categorie: 'immobilier',
      type: 'reduction', mode: 'reduction', cases: ['7FW', '7FX', '7RT', '7RU'], plafonnement: '10k', avance60: true, rang: 24,
      saisie: { libelle: 'Réduction annuelle reportée sur la déclaration', min: 0, max: 6000, pas: 10 },
      plafondTexte: 'Montant déjà calculé lors de l\'investissement. Les avantages acquis avant 2013 relèvent des anciens plafonds (25 000 € + 10 % en 2009 jusqu\'à 18 000 € + 4 % en 2012).',
      aide: 'Dispositifs fermés, seules les réductions étalées en cours restent à imputer.',
      source: B26, statut2026: 'inchangé (réductions en cours)'
    },
    {
      id: 'malraux', nom: 'Malraux (restauration immobilière)', categorie: 'immobilier',
      type: 'reduction', taux: 0.30, cases: ['7TX', '7TY'], plafonnement: 'hors', rang: 81, reportable: true,
      plafond: 400000, saisie: { libelle: 'Travaux payés dans l\'année', min: 0, max: 400000, pas: 1000 },
      plafondTexte: '400 000 € de travaux sur 4 ans. 30 % en site patrimonial remarquable avec PSMV (7TX), 22 % avec PVAP (7TY). La fraction non imputée est reportable 3 ans.',
      aide: 'Restauration complète d\'un immeuble bâti dans un site patrimonial remarquable, loué nu 9 ans. Hors plafonnement global des niches (opérations depuis 2013). Le curseur applique 30 %.',
      cours: 'Fichier 07.', source: B26 + ', art. 199 tervicies CGI', statut2026: 'inchangé'
    },
    {
      id: 'objetsMobiliers', nom: 'Conservation d\'objets mobiliers classés', categorie: 'forets-patrimoine',
      type: 'reduction', taux: 0.18, cases: ['7NZ'], plafonnement: '10k', rang: 26,
      plafond: 20000, saisie: { libelle: 'Dépenses de conservation ou de restauration', min: 0, max: 20000, pas: 100 },
      plafondTexte: '20 000 € de dépenses, soit 3 600 € de réduction.',
      aide: 'Objets mobiliers classés monuments historiques, exposés au public.',
      source: B26 + ', art. 199 duovicies CGI', statut2026: 'inchangé'
    },
    {
      id: 'chargesMH', nom: 'Charges des monuments historiques', categorie: 'forets-patrimoine',
      type: 'deduction', cases: ['6DG'], plafonnement: 'hors', calc: 'deductionLibre',
      saisie: { libelle: 'Charges déductibles (immeuble non productif de revenus)', min: 0, max: 50000, pas: 100 },
      plafondTexte: 'Pas de plafond. Hors plafonnement global.',
      aide: 'Propriétaire d\'un monument historique classé ou inscrit qui ne lui procure pas de revenus : charges foncières déduites du revenu global (100 % si ouvert au public, 50 % sinon : saisis le montant déductible).',
      source: B26 + ', art. 156 II 1° ter CGI', statut2026: 'inchangé'
    },

    /* ---------- Entreprises ---------- */
    {
      id: 'pme', nom: 'Souscription au capital de PME (IR-PME)', categorie: 'entreprises',
      type: 'reduction', taux: 0.18, cases: ['7CI'], plafonnement: '10k', rang: 83, reportable: true,
      calc: 'pme', plafond: { seul: 50000, couple: 100000 }, saisie: { libelle: 'Versements au capital', min: 0, max: 100000, pas: 500 },
      plafondTexte: '50 000 € (personne seule) ou 100 000 € (couple), en commun avec ESUS et SFS. Excédent de versements reportable 4 ans ; part écrêtée par le plafond global reportable 5 ans (7CY à 7GY).',
      aide: 'Parts de PME non cotées de moins de 7 ans, conservées 5 ans. Le cours indique 25 % : c\'est le taux majoré temporaire, la notice 2025 applique 18 %.',
      cours: 'Fichier 07 : 25 % dans le cours, 18 % dans la notice.', source: N2041 + ', art. 199 terdecies-0 A CGI', statut2026: 'Taux de 18 % attendu, à vérifier ; la JEII est ajoutée au dispositif.'
    },
    {
      id: 'esus', nom: 'Entreprises solidaires d\'utilité sociale (ESUS)', categorie: 'entreprises',
      type: 'reduction', taux: 0.25, cases: ['7CO'], plafonnement: '10k', rang: 84, reportable: true,
      calc: 'pme', plafond: { seul: 50000, couple: 100000 }, saisie: { libelle: 'Versements au capital', min: 0, max: 100000, pas: 500 },
      plafondTexte: 'Plafond commun avec l\'IR-PME (50 000 € ou 100 000 €).',
      aide: 'Entreprises agréées ESUS (insertion, logement très social…).',
      source: B26 + ', art. 199 terdecies-0 AA CGI', statut2026: 'Taux de 25 % prorogé jusqu\'en 2027.'
    },
    {
      id: 'sfs', nom: 'Sociétés foncières solidaires (SFS)', categorie: 'entreprises',
      type: 'reduction', taux: 0.25, cases: ['7GW'], plafonnement: '10k', rang: 85, reportable: true,
      calc: 'pme', plafond: { seul: 50000, couple: 100000 }, saisie: { libelle: 'Versements au capital', min: 0, max: 100000, pas: 500 },
      plafondTexte: 'Plafond commun avec l\'IR-PME. Part écrêtée par le plafond global reportable 5 ans (7BS à 7BW).',
      aide: 'Foncières solidaires agréées (logement des personnes défavorisées).',
      source: N2041, statut2026: 'inchangé'
    },
    {
      id: 'jei', nom: 'Jeunes entreprises innovantes (JEI)', categorie: 'entreprises',
      type: 'reduction', taux: 0.30, cases: ['7CR'], plafonnement: '10k', rang: 43,
      calc: 'jei', plafond: { seul: 75000, couple: 150000 }, saisie: { libelle: 'Versements au capital', min: 0, max: 150000, pas: 500 },
      plafondTexte: '75 000 € ou 150 000 € de versements ; réduction JEI + JEIR limitée à 50 000 € cumulés sur 2024-2028.',
      aide: 'Souscription au capital d\'une JEI dont les dépenses de recherche dépassent 30 % des charges.',
      source: N2041, statut2026: 'inchangé'
    },
    {
      id: 'jeir', nom: 'Jeunes entreprises innovantes de rupture (JEIR)', categorie: 'entreprises',
      type: 'reduction', taux: 0.50, cases: ['7DZ'], plafonnement: '10k', rang: 44,
      calc: 'jei', plafond: { seul: 50000, couple: 100000 }, saisie: { libelle: 'Versements au capital', min: 0, max: 100000, pas: 500 },
      plafondTexte: '50 000 € ou 100 000 € de versements ; plafond de 50 000 € de réduction JEI + JEIR sur 2024-2028.',
      aide: 'JEI dont les dépenses de recherche dépassent 30 % et qui remplissent les critères de performance.',
      source: N2041, statut2026: 'inchangé'
    },
    {
      id: 'fcpi', nom: 'Parts de FCPI (à partir du 28/09/2025)', categorie: 'entreprises',
      type: 'reduction', taux: 0.25, cases: ['7GR'], plafonnement: '10k', rang: 45, calc: 'fcpi',
      plafond: { seul: 12000, couple: 24000 }, saisie: { libelle: 'Souscriptions', min: 0, max: 24000, pas: 100 },
      plafondTexte: '12 000 € ou 24 000 € de souscriptions, en commun avec les FCPI souscrits avant le 28/09/2025 (7GQ, 18 %). 25 % pour les souscriptions du 28/09 au 31/12/2025.',
      aide: 'Fonds communs de placement dans l\'innovation, parts conservées 5 ans.',
      cours: 'Fichier 07 : 25 % seulement à partir du 28/09/2025.', source: N2041,
      statut2026: 'Depuis le 21/02/2026, seuls les FCPI investis en JEI ouvriraient droit à la réduction : taux à vérifier.'
    },
    {
      id: 'fcpi18', nom: 'Parts de FCPI (avant le 28/09/2025)', categorie: 'entreprises',
      type: 'reduction', taux: 0.18, cases: ['7GQ'], plafonnement: '10k', rang: 45, calc: 'fcpi',
      plafond: { seul: 12000, couple: 24000 }, saisie: { libelle: 'Souscriptions', min: 0, max: 24000, pas: 100 },
      plafondTexte: '12 000 € ou 24 000 € de souscriptions, en commun avec les FCPI souscrits à partir du 28/09/2025 (7GR, 25 %).',
      aide: 'Fonds communs de placement dans l\'innovation souscrits du 01/01 au 27/09/2025, parts conservées 5 ans.',
      cours: 'Cas NACORO : FCPI souscrits début 2025, 18 %, case 7GQ.', source: N2041, annees: ['2025']
    },
    {
      id: 'fipCorse', nom: 'FIP Corse', categorie: 'entreprises',
      type: 'reduction', taux: 0.30, cases: ['7FM'], plafonnement: '10k', rang: 46,
      plafond: { seul: 12000, couple: 24000 }, saisie: { libelle: 'Souscriptions', min: 0, max: 24000, pas: 100 },
      plafondTexte: '12 000 € ou 24 000 €.', aide: 'Les FIP de métropole n\'ouvrent plus droit à réduction.',
      source: N2041, statut2026: 'inchangé'
    },
    {
      id: 'fipOutreMer', nom: 'FIP outre-mer', categorie: 'outre-mer',
      type: 'reduction', taux: 0.30, cases: ['7FL'], plafonnement: '10k', rang: 47,
      plafond: { seul: 12000, couple: 24000 }, saisie: { libelle: 'Souscriptions', min: 0, max: 24000, pas: 100 },
      plafondTexte: '12 000 € ou 24 000 €.', aide: 'Fonds investis dans des PME d\'outre-mer.',
      source: N2041, statut2026: 'inchangé'
    },
    {
      id: 'presse', nom: 'Souscription au capital d\'entreprises de presse', categorie: 'entreprises',
      type: 'reduction', taux: 0.30, cases: ['7MX', '7MY'], plafonnement: '10k', rang: 48,
      plafond: { seul: 10000, couple: 20000 }, saisie: { libelle: 'Versements', min: 0, max: 20000, pas: 100 },
      plafondTexte: '10 000 € ou 20 000 €. 30 % (7MX) ou 50 % pour les entreprises solidaires de presse d\'information (7MY) : le curseur applique 30 %.',
      aide: 'Versements faits à partir du 15/02/2025.', source: N2041, statut2026: 'inchangé'
    },
    {
      id: 'repriseSociete', nom: 'Intérêts d\'emprunt pour reprise de société', categorie: 'entreprises',
      type: 'reduction', taux: 0.25, cases: ['7FH'], plafonnement: '10k', rang: 49,
      plafond: { seul: 20000, couple: 40000 }, saisie: { libelle: 'Intérêts payés', min: 0, max: 40000, pas: 100 },
      plafondTexte: '20 000 € ou 40 000 € d\'intérêts. Emprunts contractés jusqu\'au 31/12/2011.',
      aide: 'Dispositif fermé, seuls les emprunts en cours subsistent. Inclusion dans le plafonnement global à vérifier.',
      source: N2041, statut2026: 'inchangé'
    },
    {
      id: 'sofica', nom: 'SOFICA (cinéma)', categorie: 'entreprises',
      type: 'reduction', taux: 0.30, cases: ['7FN', '7GN', '7EN'], plafonnement: '18k', rang: 50,
      calc: 'sofica', saisie: { libelle: 'Souscriptions', min: 0, max: 18000, pas: 100 },
      plafondTexte: '25 % du revenu net global, dans la limite de 18 000 €. 30 %, 36 % ou 48 % selon les engagements de la SOFICA : le curseur applique 30 %.',
      aide: 'Plafond global porté à 18 000 € pour cette niche.', source: N2041 + ', art. 199 unvicies CGI', statut2026: 'inchangé'
    },

    /* ---------- Outre-mer ---------- */
    {
      id: 'girardin', nom: 'Girardin industriel (outre-mer)', categorie: 'outre-mer',
      type: 'reduction', mode: 'reduction', cases: ['HLS', 'HLT'], plafonnement: '18k', rang: 30, partPlafond: 0.44,
      saisie: { libelle: 'Réduction d\'impôt obtenue (montant annoncé par le monteur)', min: 0, max: 60000, pas: 100 },
      plafondTexte: 'Plafond spécifique outre-mer (40 000 €, à vérifier) puis plafond global de 18 000 €, où la réduction ne compte que pour sa part non rétrocédée (44 % avec rétrocession de 56 %, 34 % avec 66 %).',
      aide: 'Investissement productif outre-mer via un monteur : l\'apport est inférieur à la réduction obtenue (rentabilité en un an). Le simulateur retient 44 % de la réduction dans le plafond global.',
      cours: 'Fichier 07.', source: B26 + ' p. 318, art. 199 undecies B CGI', statut2026: 'inchangé'
    },
    {
      id: 'logementOutreMer', nom: 'Logement social outre-mer (Girardin logement)', categorie: 'outre-mer',
      type: 'reduction', mode: 'reduction', cases: ['HYJ'], plafonnement: '18k', rang: 31, partPlafond: 0.35,
      saisie: { libelle: 'Réduction d\'impôt obtenue', min: 0, max: 40000, pas: 100 },
      plafondTexte: 'Plafond spécifique outre-mer puis plafond global de 18 000 €, pour la seule part non rétrocédée (35 % retenus ici, taux à vérifier).',
      aide: 'Logements sociaux outre-mer (art. 199 undecies C). Pas d\'avance en janvier.',
      source: B26 + ' p. 318', statut2026: 'inchangé'
    },
    {
      id: 'pinelOutreMer', nom: 'Pinel outre-mer, réduction annuelle', categorie: 'outre-mer',
      type: 'reduction', mode: 'reduction', cases: ['7RD', '7RH', '7MM', '7JP', '7JQ', '7JX', '7JY', '7JK', '7JL', '7IC', '7ID', '7KP', '7KQ'], plafonnement: '18k', avance60: true, rang: 32,
      saisie: { libelle: 'Réduction de l\'année', min: 0, max: 12000, pas: 10 },
      plafondTexte: 'Taux de 23 %, 29 % ou 32 % selon la durée (2014-2022), puis 21,5 à 29 % (2023) et 20 à 26 % (2024). Plafond global de 18 000 €.',
      aide: 'Acquisitions terminées le 31/12/2024, réductions en cours.', source: B26, statut2026: 'inchangé (réductions en cours)'
    },

    /* ---------- Forêts ---------- */
    {
      id: 'foretAcquisition', nom: 'Investissement forestier : acquisition (DEFI forêt)', categorie: 'forets-patrimoine',
      type: 'reduction', taux: 0.25, cases: ['7UN'], plafonnement: '10k', rang: 60,
      plafond: { seul: 6250, couple: 12500 }, saisie: { libelle: 'Prix d\'acquisition de bois, parts de GFF ou de GFA', min: 0, max: 12500, pas: 100 },
      plafondTexte: '6 250 € ou 12 500 € (plafonds de la notice ; le cours donne d\'autres montants).',
      aide: 'Bois et forêts ou parts de groupements forestiers, engagement de gestion durable de 15 ans.',
      cours: 'Fichier 07 : plafonds différents dans le cours.', source: N2041 + ', art. 199 decies H CGI', statut2026: 'inchangé'
    },
    {
      id: 'foretTravaux', nom: 'Investissement forestier : travaux', categorie: 'forets-patrimoine',
      type: 'reduction', taux: 0.25, cases: ['7UP', '7UT'], plafonnement: '10k', rang: 82, reportable: true,
      plafond: { seul: 6250, couple: 12500 }, saisie: { libelle: 'Travaux forestiers payés', min: 0, max: 12500, pas: 100 },
      plafondTexte: '6 250 € ou 12 500 €, excédent reportable 4 ans (8 ans après un sinistre).',
      aide: 'Travaux dans une forêt d\'au moins 10 hectares d\'un seul tenant.', source: N2041, statut2026: 'inchangé'
    },
    {
      id: 'foretAssurance', nom: 'Investissement forestier : contrat d\'assurance', categorie: 'forets-patrimoine',
      type: 'reduction', taux: 0.76, cases: ['7UL'], plafonnement: '10k', rang: 62,
      plafond: { seul: 6250, couple: 12500 }, saisie: { libelle: 'Cotisations d\'assurance tempête', min: 0, max: 3000, pas: 10 },
      plafondTexte: '6 € par hectare assuré, dans la limite de 6 250 € ou 12 500 €. Saisis la cotisation retenue.',
      aide: 'Assurance contre les risques de tempête.', source: N2041, statut2026: 'inchangé'
    },
    {
      id: 'foretDfci', nom: 'Défense des forêts contre l\'incendie (DFCI)', categorie: 'forets-patrimoine',
      type: 'reduction', taux: 0.50, cases: ['7UC'], plafonnement: '10k', rang: 63,
      plafond: 1000, saisie: { libelle: 'Cotisations à une association DFCI', min: 0, max: 1500, pas: 10 },
      plafondTexte: '1 000 €. Inclusion dans le plafonnement global à vérifier.', aide: 'Cotisations versées aux associations syndicales autorisées de DFCI.',
      source: N2041, statut2026: 'inchangé'
    },

    /* ---------- Dépendance et santé ---------- */
    {
      id: 'ehpad', nom: 'Dépendance : frais d\'hébergement en EHPAD', categorie: 'dependance-sante',
      type: 'reduction', taux: 0.25, cases: ['7CD', '7CE'], plafonnement: 'hors', avance60: true, rang: 4,
      plafond: 10000, saisie: { libelle: 'Frais de dépendance et d\'hébergement, APA déduite (une personne)', min: 0, max: 15000, pas: 50 },
      plafondTexte: '10 000 € par personne hébergée, soit 2 500 € de réduction. Pour une deuxième personne (7CE), refais le calcul ou augmente le plafond.',
      aide: 'Frais de dépendance et d\'hébergement dans un établissement pour personnes âgées dépendantes.',
      cours: 'Fichier 07.', source: N2041 + ' § 9.11, art. 199 quindecies CGI', statut2026: 'inchangé'
    },
    {
      id: 'accueil75', nom: 'Accueil d\'une personne de plus de 75 ans', categorie: 'dependance-sante',
      type: 'deduction', cases: ['6EU', '6EV'], plafonnement: 'hors', calc: 'accueil75',
      saisie: { libelle: 'Frais d\'accueil sous ton toit', min: 0, max: 9000, pas: 50 },
      plafondTexte: '4 075 € par personne accueillie pour 2025 (environ 4 161 € pour 2026), sans justificatif.',
      aide: 'Personne de plus de 75 ans aux revenus modestes, autre qu\'un ascendant à qui tu verses déjà une pension.',
      source: B26 + ', art. 156 II 2° ter CGI', statut2026: 'Seuil indexé (estimation 4 161 €).'
    },
    {
      id: 'autonomie', nom: 'Équipements pour personnes âgées ou handicapées (7WI)', categorie: 'dependance-sante',
      type: 'credit', remboursable: true, taux: 0.25, cases: ['7WI'], plafonnement: 'hors',
      calc: 'autonomie', saisie: { libelle: 'Équipements payés en 2025', min: 0, max: 12000, pas: 50 },
      plafondTexte: '5 000 € (personne seule) ou 10 000 € (couple) + 400 € par personne à charge, sur 5 années consécutives.',
      aide: 'Équipements de la résidence principale pour l\'autonomie (sous conditions de revenus). Dépenses jusqu\'au 31/12/2025 ; aucune prorogation trouvée.',
      source: N2041 + ' § 9.13, art. 200 quater A CGI', annees: ['2025']
    },

    /* ---------- Logement et énergie ---------- */
    {
      id: 'pprt', nom: 'Travaux de prévention des risques technologiques (PPRT)', categorie: 'logement-energie',
      type: 'credit', remboursable: true, taux: 0.40, cases: ['7WL', '7WR'], plafonnement: 'hors',
      plafond: 20000, saisie: { libelle: 'Travaux prescrits par un PPRT', min: 0, max: 20000, pas: 100 },
      plafondTexte: '20 000 € par logement, soit 8 000 € de crédit. Inclusion dans le plafonnement global à vérifier.',
      aide: 'Logement situé dans le périmètre d\'un plan de prévention des risques technologiques.',
      source: N2041 + ' § 9.13', statut2026: 'Applicable jusqu\'au 31/12/2026.'
    },
    {
      id: 'borneRecharge', nom: 'Borne de recharge pour véhicule électrique', categorie: 'logement-energie',
      type: 'credit', remboursable: true, taux: 0.75, cases: ['7ZQ', '7ZR', '7ZS', '7ZT'], plafonnement: '10k',
      calc: 'borne', plafondAvantage: { seul: 500, couple: 1000 }, saisie: { libelle: 'Coût d\'achat et de pose', min: 0, max: 3000, pas: 10 },
      plafondTexte: '500 € de crédit par système de charge, un par personne (1 000 € pour un couple).',
      aide: 'Dépenses payées jusqu\'au 31/12/2025, résidence principale ou secondaire.', source: N2041, annees: ['2025']
    },

    /* ---------- Divers ---------- */
    {
      id: 'syndicats', nom: 'Cotisations syndicales', categorie: 'divers',
      type: 'credit', remboursable: true, taux: 0.66, cases: ['7AC', '7AE', '7AG'], plafonnement: 'hors', avance60: true,
      calc: 'syndicats', saisie: { libelle: 'Cotisations versées', min: 0, max: 1500, pas: 10 },
      plafondTexte: '1 % des salaires et pensions déclarés, avant l\'abattement de 10 %. Rien si tu optes pour les frais réels : la cotisation est alors déduite comme frais.',
      aide: 'Cotisations à un syndicat de salariés ou de fonctionnaires.', source: N2041 + ' § 9.13, art. 199 quater C CGI', statut2026: 'inchangé'
    },
    {
      id: 'autresDeductions', nom: 'Autres déductions du revenu global (6DD)', categorie: 'divers',
      type: 'deduction', cases: ['6DD'], plafonnement: 'hors', calc: 'deductionLibre',
      saisie: { libelle: 'Montant déductible', min: 0, max: 20000, pas: 50 },
      plafondTexte: 'Selon la charge : rentes versées à titre obligatoire, versements PERCO ou épargne salariale bloqués, frais d\'accueil…',
      aide: 'Case fourre-tout pour les charges déductibles qui n\'ont pas leur propre ligne.', source: B26, statut2026: 'inchangé'
    }
  ];

  return { CATEGORIES, PARAMS: { '2025': P2025, '2026': P2026 }, IFI, NICHES };
});
