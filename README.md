# Simulateur d'impôt sur le revenu

Estimation de l'impôt sur le revenu français : revenus 2025 (loi de finances 2026) et revenus 2026 (projet de loi de finances 2027, tant que la loi n'est pas publiée). Niches fiscales, versements PER (salariés et indépendants), sorties de PER, gérants majoritaires, micro-entreprise et BNC, foncier et meublés, revenus du capital, assurance-vie case par case, plus-values de titres (PEA, crypto, départ en retraite d'un dirigeant), actions gratuites et BSPCE, plus-value immobilière, rattachement au foyer des parents, domicile en métropole ou en outre-mer (réfaction de l'impôt), prélèvement à la source, IFI, comparaison de deux scénarios et vue sur plusieurs années.

**Ce n'est pas un avis d'imposition.** Les montants sont des estimations à vérifier sur impots.gouv.fr. Les paramètres non confirmés par un texte officiel portent la mention « à vérifier », dans `parametres.js` et dans les alertes de la page.

## Vie privée

Tout le calcul se fait dans le navigateur. Aucune donnée n'est envoyée : la saisie est gardée sur l'appareil (stockage local du navigateur) et s'efface avec les données du site.

## Utiliser

- Ouvrir la page GitHub Pages de ce dépôt.
- Sur iPhone : Safari, bouton Partager, « Sur l'écran d'accueil ». L'app s'ouvre ensuite en plein écran et marche sans réseau.
- Sur ordinateur : bouton Imprimer de la page pour un PDF.
- La saisie suit les 5 étapes du calcul : revenu brut global, revenu net imposable, impôt au barème, réductions d'impôt, crédits d'impôt et solde. Chaque étape rappelle les cases à ne pas oublier et se coche quand elles sont remplies.

## Fichiers

| Fichier | Rôle |
|---|---|
| `index.html` | Interface (HTML, CSS et JS, sans dépendance) |
| `moteur.js` | Moteur de calcul, utilisable aussi dans Node |
| `parametres.js` | Barèmes, plafonds et taux par année, avec leurs sources |
| `manifest.webmanifest`, `sw.js`, `icones/` | Installation sur l'écran d'accueil et usage hors ligne |
| `tests/moteur.test.js` | Tests du moteur : `node --test tests/moteur.test.js` |

## Sources

Code général des impôts, BOFiP, notice 2041 et brochure pratique de l'impôt sur le revenu, service-public.fr. Chaque paramètre cite sa source dans `parametres.js`.
