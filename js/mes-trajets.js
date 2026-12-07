/**
 * GreenMobility — js/mes-trajets.js
 * Page Mes trajets et statistiques (mes-trajets.html).
 *
 * - « Mes réservations » et « Mes trajets proposés », avec badges et filtres
 *   Tous / À venir / Passés / Annulés (EF-MES-01 à EF-MES-03).
 * - Annulation d'une réservation à venir et retrait d'une offre, avec
 *   confirmation (EF-MES-04, EF-MES-05, RG-05, RG-07, RG-10).
 * - Indicateurs, histogramme SVG du CO₂ par mois et barre de répartition des
 *   dépenses, recalculés après chaque action (EF-MES-06 à EF-MES-08).
 * - Hypothèses de calcul affichées (EF-MES-09) et réinitialisation de la démo.
 * - Export de mes données : copie complète en JSON et réservations en CSV (EF-MES-11).
 * - Mon profil : coordonnées, rôle et photo, sans mot de passe ; le rôle « conducteur »
 *   place les trajets proposés avant les réservations (EF-MES-12).
 */
"use strict";

const elMes = {
  kpi: {
    trajets: document.getElementById("kpi-trajets"),
    trajetsDetail: document.getElementById("kpi-trajets-detail"),
    depenses: document.getElementById("kpi-depenses"),
    depensesDetail: document.getElementById("kpi-depenses-detail"),
    economies: document.getElementById("kpi-economies"),
    economiesDetail: document.getElementById("kpi-economies-detail"),
    co2: document.getElementById("kpi-co2"),
    co2Detail: document.getElementById("kpi-co2-detail"),
  },
  graphiqueCO2: document.getElementById("graphique-co2"),
  repartition: document.getElementById("repartition-depenses"),
  corpsReservations: document.getElementById("corps-reservations"),
  corpsOffres: document.getElementById("corps-offres"),
  videReservations: document.getElementById("vide-reservations"),
  videOffres: document.getElementById("vide-offres"),
  compteurReservations: document.getElementById("menu-compteur-reservations"),
  compteurOffres: document.getElementById("menu-compteur-offres"),
  limites: document.getElementById("hypotheses-limites"),
  exportJsonContenu: document.getElementById("export-json-contenu"),
  exportCsvContenu: document.getElementById("export-csv-contenu"),
  btnExportJson: document.getElementById("btn-export-json"),
  btnExportCsv: document.getElementById("btn-export-csv"),
};

/** Filtre actif de chaque liste. */
const filtres = { reservations: "tous", offres: "tous" };

/** Correspondance entre filtres et statuts calculés. */
const FILTRES_STATUTS = Object.freeze({
  reservations: { "a-venir": ["a-venir"], passes: ["effectuee"], annules: ["annulee"] },
  offres: { "a-venir": ["publie", "complet"], passes: ["termine"], annules: ["retire"] },
});

/** Textes des états vides : [liste vide, filtre sans résultat]. */
const TEXTES_VIDES = Object.freeze({
  reservations: ["Vous n'avez encore réservé aucun trajet.", "Aucune réservation ne correspond à ce filtre."],
  offres: ["Vous n'avez encore proposé aucun trajet.", "Aucun trajet proposé ne correspond à ce filtre."],
});

/* --- Préparation des données -------------------------------------------------------- */

/**
 * Rassemble trajets et réservations avec leurs statuts calculés.
 * @returns {{mesReservations: Object[], mesOffres: Object[], recues: Object[], trajetsParId: Map<string, Object>}}
 */
function preparerDonnees() {
  const trajets = lireTrajets();
  const reservations = lireReservations();
  const trajetsParId = new Map(trajets.map((t) => [t.id, t]));
  const maintenant = new Date();

  const avecTrajet = (r) => {
    const trajet = trajetsParId.get(r.trajetId);
    return { ...r, trajet, statutAffiche: statutReservation(r, trajet, maintenant), distance: trajet ? distanceEntre(trajet.depart, trajet.destination) || 0 : 0 };
  };

  const mesReservations = reservations.filter((r) => r.parMoi).map(avecTrajet).filter((r) => r.trajet);
  const mesOffres = trajets.filter((t) => t.auteur === "moi").map((t) => ({ ...t, statutAffiche: statutTrajet(t, maintenant) }));
  const idsOffres = new Set(mesOffres.map((t) => t.id));
  const recues = reservations.filter((r) => !r.parMoi && idsOffres.has(r.trajetId)).map(avecTrajet);
  return { mesReservations, mesOffres, recues, trajetsParId };
}

/**
 * Tri : d'abord les éléments à venir (du plus proche au plus lointain), puis les autres (du plus récent au plus ancien).
 * @param {Object} a
 * @param {Object} b
 * @param {(x: Object) => boolean} estAVenir
 * @param {(x: Object) => Object} trajetDe
 * @returns {number}
 */
function comparerChronologie(a, b, estAVenir, trajetDe) {
  const aVenirA = estAVenir(a);
  const aVenirB = estAVenir(b);
  if (aVenirA !== aVenirB) {
    return aVenirA ? -1 : 1;
  }
  const ecart = dateHeureTrajet(trajetDe(a)) - dateHeureTrajet(trajetDe(b));
  return aVenirA ? ecart : -ecart;
}

/* --- Indicateurs (EF-MES-06, §7.2) ---------------------------------------------------- */

/**
 * @param {ReturnType<typeof preparerDonnees>} donnees
 */
function calculerIndicateurs({ mesReservations, mesOffres, recues }) {
  const confirmees = mesReservations.filter((r) => r.statut === "confirmee");
  const recuesConfirmees = recues.filter((r) => r.statut === "confirmee");
  const offresActives = mesOffres.filter((t) => t.statut !== "retire");

  return {
    nbReservations: mesReservations.filter((r) => r.statut !== "annulee").length,
    nbOffres: offresActives.length,
    depenses: confirmees.reduce((s, r) => s + r.total, 0),
    nbConfirmees: confirmees.length,
    economies: confirmees.reduce((s, r) => s + calculerEconomie(r.distance, r.prixUnitaire, r.places), 0),
    fraisPartages: recuesConfirmees.reduce((s, r) => s + r.total, 0),
    co2: [...confirmees, ...recuesConfirmees].reduce((s, r) => s + calculerCO2(r.distance, r.places), 0),
    kmEvites: [...confirmees, ...recuesConfirmees].reduce((s, r) => s + r.distance * r.places, 0),
  };
}

/** @param {ReturnType<typeof calculerIndicateurs>} ind */
function afficherIndicateurs(ind) {
  const k = elMes.kpi;
  k.trajets.textContent = formaterNombre(ind.nbReservations + ind.nbOffres);
  k.trajetsDetail.textContent = `${pluriel(ind.nbReservations, "réservation")} · ${pluriel(ind.nbOffres, "offre")}`;
  k.depenses.textContent = formaterMontant(ind.depenses);
  k.depensesDetail.textContent = `Sur ${pluriel(ind.nbConfirmees, "réservation confirmée", "réservations confirmées")}`;
  k.economies.textContent = formaterMontant(ind.economies);
  k.economiesDetail.textContent = `+ ${formaterMontant(ind.fraisPartages)} de frais partagés comme conducteur`;
  k.co2.textContent = formaterCO2(ind.co2);
  k.co2Detail.textContent = `≈ ${formaterNombre(ind.kmEvites)} km seul en voiture évités`;
}

/* --- Histogramme SVG du CO₂ par mois (EF-MES-07) --------------------------------------- */

const NS_SVG = "http://www.w3.org/2000/svg";
const MOIS_AFFICHES_MAX = 6;

/**
 * Crée un élément SVG.
 * @param {string} balise
 * @param {Object<string, string|number>} attributs
 * @param {string} [texte]
 * @returns {SVGElement}
 */
function elementSVG(balise, attributs, texte) {
  const element = document.createElementNS(NS_SVG, balise);
  for (const [nom, valeur] of Object.entries(attributs)) {
    element.setAttribute(nom, String(valeur));
  }
  if (texte !== undefined) {
    element.textContent = texte;
  }
  return element;
}

/**
 * CO₂ évité par mois, séparé entre trajets effectués et à venir.
 * @param {Object[]} reservations - Réservations confirmées (passager et conducteur).
 * @returns {Array<{mois: string, effectue: number, prevu: number}>}
 */
function co2ParMois(reservations) {
  const parMois = new Map();
  for (const r of reservations) {
    const mois = cleMois(r.trajet.date);
    const valeur = parMois.get(mois) || { mois, effectue: 0, prevu: 0 };
    valeur[r.statutAffiche === "effectuee" ? "effectue" : "prevu"] += calculerCO2(r.distance, r.places);
    parMois.set(mois, valeur);
  }
  if (parMois.size === 0) {
    return [];
  }
  // Mois consécutifs, y compris ceux sans trajet, limités aux 6 derniers.
  const cles = Array.from(parMois.keys()).sort();
  const serie = [];
  for (let mois = cles[0]; mois <= cles[cles.length - 1]; mois = moisSuivant(mois)) {
    serie.push(parMois.get(mois) || { mois, effectue: 0, prevu: 0 });
  }
  return serie.slice(-MOIS_AFFICHES_MAX);
}

/**
 * Graduation « ronde » au-dessus du maximum (5, 10, 20, 25, 50…).
 * @param {number} max
 * @returns {number}
 */
function maximumRond(max) {
  const puissance = 10 ** Math.floor(Math.log10(Math.max(max, 1)));
  const pas = [1, 2, 2.5, 5, 10].find((p) => p * puissance >= max) || 10;
  return pas * puissance;
}

/**
 * Dessine l'histogramme à la largeur réelle de la zone : le texte garde sa taille.
 * @param {Array<{mois: string, effectue: number, prevu: number}>} serie
 */
function dessinerHistogramme(serie) {
  const zone = elMes.graphiqueCO2;
  if (serie.length === 0) {
    zone.replaceChildren(creerElement("p", { classe: "graphique__vide", texte: "Aucun trajet partagé pour le moment : réservez ou proposez un trajet pour voir votre impact." }));
    return;
  }

  const largeur = Math.max(260, Math.round(zone.clientWidth));
  const hauteur = 220;
  const marge = { haut: 24, droite: 8, bas: 28, gauche: 40 };
  const largeurUtile = largeur - marge.gauche - marge.droite;
  const hauteurUtile = hauteur - marge.haut - marge.bas;
  const max = maximumRond(Math.max(...serie.map((m) => m.effectue + m.prevu)));
  const y = (valeur) => marge.haut + hauteurUtile - (valeur / max) * hauteurUtile;
  const colonne = largeurUtile / serie.length;
  const largeurBarre = Math.min(48, colonne * 0.6);

  const descriptif = serie
    .map((m) => `${formaterMois(m.mois, "long")} : ${formaterCO2(m.effectue)} effectués, ${formaterCO2(m.prevu)} à venir`)
    .join(" ; ");

  const svg = elementSVG("svg", { class: "histogramme", viewBox: `0 0 ${largeur} ${hauteur}`, width: largeur, height: hauteur, role: "img", "aria-labelledby": "histogramme-titre histogramme-desc" });
  svg.append(
    elementSVG("title", { id: "histogramme-titre" }, "CO₂ évité par mois, en kilogrammes"),
    elementSVG("desc", { id: "histogramme-desc" }, descriptif)
  );

  // Graduations horizontales : 0, moitié et maximum.
  for (const valeur of [0, max / 2, max]) {
    svg.append(
      elementSVG("line", { class: valeur === 0 ? "histogramme__axe" : "histogramme__grille", x1: marge.gauche, x2: largeur - marge.droite, y1: y(valeur), y2: y(valeur) }),
      elementSVG("text", { class: "histogramme__libelle", x: marge.gauche - 8, y: y(valeur) + 4, "text-anchor": "end" }, formaterNombre(valeur, valeur % 1 ? 1 : 0))
    );
  }

  serie.forEach((m, i) => {
    const centre = marge.gauche + colonne * i + colonne / 2;
    const x = centre - largeurBarre / 2;
    const total = m.effectue + m.prevu;
    const groupe = elementSVG("g", {});
    groupe.append(elementSVG("title", {}, `${formaterMois(m.mois, "long")} : ${formaterCO2(total)}`));
    if (m.effectue > 0) {
      groupe.append(elementSVG("rect", { class: "histogramme__barre", x, y: y(m.effectue), width: largeurBarre, height: y(0) - y(m.effectue), rx: 4 }));
    }
    if (m.prevu > 0) {
      groupe.append(elementSVG("rect", { class: "histogramme__barre histogramme__barre--prevue", x, y: y(total), width: largeurBarre, height: y(m.effectue) - y(total), rx: 4 }));
    }
    if (total > 0) {
      groupe.append(elementSVG("text", { class: "histogramme__valeur", x: centre, y: y(total) - 6, "text-anchor": "middle" }, formaterNombre(total, 1)));
    }
    groupe.append(elementSVG("text", { class: "histogramme__libelle", x: centre, y: hauteur - 8, "text-anchor": "middle" }, formaterMois(m.mois)));
    svg.append(groupe);
  });

  const legende = creerElement("div", { classe: "legende", attributs: { "aria-hidden": "true" } }, [
    creerElement("span", { classe: "legende__element" }, [creerElement("span", { classe: "legende__pastille" }), "Trajets effectués"]),
    creerElement("span", { classe: "legende__element" }, [creerElement("span", { classe: "legende__pastille legende__pastille--prevue" }), "Trajets à venir"]),
  ]);
  zone.replaceChildren(svg, legende);
}

/* --- Répartition des dépenses (barre CSS) ---------------------------------------------- */

/** @param {ReturnType<typeof calculerIndicateurs>} ind */
function dessinerRepartition(ind) {
  const zone = elMes.repartition;
  if (ind.nbConfirmees === 0) {
    zone.replaceChildren(creerElement("p", { classe: "graphique__vide", texte: "Aucune réservation confirmée : la répartition apparaîtra après votre première réservation." }));
    return;
  }
  const total = ind.depenses + ind.economies;
  const partPayee = total > 0 ? Math.round((ind.depenses / total) * 100) : 100;
  const partEconomisee = 100 - partPayee;

  const segmentPaye = creerElement("span", { classe: "repartition__segment" });
  segmentPaye.style.width = `${partPayee}%`;
  const segmentEconomise = creerElement("span", { classe: "repartition__segment repartition__segment--succes" });
  segmentEconomise.style.width = `${partEconomisee}%`;

  const ligne = (classePastille, libelle, valeur, part) =>
    creerElement("li", { classe: "repartition__ligne" }, [
      creerElement("span", { classe: "repartition__libelle" }, [creerElement("span", { classe: `legende__pastille${classePastille}`, attributs: { "aria-hidden": "true" } }), `${libelle} (${part} %)`]),
      creerElement("span", { classe: "repartition__valeur", texte: formaterMontant(valeur) }),
    ]);

  // Coût seul = montant payé + économie, car l'économie vaut max(0, coût seul − prix).
  zone.replaceChildren(creerElement("div", { classe: "repartition" }, [
    creerElement("p", { classe: "repartition__total" }, ["Coût estimé seul en voiture", creerElement("strong", { texte: formaterMontant(total) })]),
    creerElement("div", { classe: "repartition__barre", attributs: { role: "img", "aria-label": `Payé ${partPayee} %, économisé ${partEconomisee} %` } }, [segmentPaye, segmentEconomise]),
    creerElement("ul", { classe: "repartition__liste" }, [
      ligne("", "Payé au conducteur", ind.depenses, partPayee),
      ligne(" legende__pastille--succes", "Économisé grâce au covoiturage", ind.economies, partEconomisee),
    ]),
  ]));
}

/* --- Tableaux ----------------------------------------------------------------------------- */

/**
 * Cellule de tableau avec son libellé (affiché sur mobile).
 * @param {string} libelle
 * @param {Array<Node|string>|string} contenu
 * @param {string} [classe]
 * @returns {HTMLTableCellElement}
 */
function cellule(libelle, contenu, classe = "") {
  return creerElement("td", { classe, attributs: { "data-label": libelle } }, contenu);
}

/** @param {Object} trajet @param {string} secondaire @returns {HTMLElement} */
function celluleTrajet(trajet, secondaire) {
  return cellule("Trajet", [
    creerElement("span", { classe: "tableau-donnees__trajet" }, [
      libelleTrajet(trajet),
      creerElement("span", { classe: "tableau-donnees__secondaire", texte: secondaire }),
    ]),
  ]);
}

/**
 * Dernière cellule : boutons d'action, ou cellule vide si aucune action n'est possible.
 * @param {HTMLElement[]} actions
 * @returns {HTMLTableCellElement}
 */
function celluleActions(actions) {
  return creerElement("td", { classe: "tableau-donnees__actions" }, actions.length ? [creerElement("div", { classe: "tableau-donnees__boutons" }, actions)] : []);
}

/** @param {Object} trajet @returns {HTMLElement} Cellule « sam. 12 déc. 2026 », heure dessous. */
function celluleDate(trajet) {
  return cellule("Date", [
    creerElement("span", { classe: "tableau-donnees__date" }, [
      formaterDate(trajet.date, "moyen"),
      creerElement("span", { classe: "tableau-donnees__secondaire", texte: trajet.heure }),
    ]),
  ]);
}

/**
 * Applique le filtre, met à jour les compteurs des puces et l'état vide.
 * @param {"reservations"|"offres"} liste
 * @param {Object[]} elements
 * @returns {Object[]} Éléments à afficher.
 */
function filtrerListe(liste, elements) {
  const groupe = document.querySelector(`[data-filtres="${liste}"]`);
  const statuts = FILTRES_STATUTS[liste];
  const compter = (filtre) => (filtre === "tous" ? elements.length : elements.filter((e) => statuts[filtre].includes(e.statutAffiche)).length);
  groupe.querySelectorAll(".puce").forEach((puce) => {
    puce.setAttribute("aria-pressed", String(puce.dataset.filtre === filtres[liste]));
    puce.querySelector(".puce__compteur").textContent = String(compter(puce.dataset.filtre));
  });
  const filtre = filtres[liste];
  return filtre === "tous" ? elements : elements.filter((e) => statuts[filtre].includes(e.statutAffiche));
}

/**
 * Affiche ou masque l'état vide d'une liste.
 * @param {"reservations"|"offres"} liste
 * @param {HTMLElement} corps - tbody
 * @param {HTMLElement} vide - .etat-vide
 * @param {number} total - Nombre d'éléments avant filtre.
 * @param {number} affiches - Nombre d'éléments affichés.
 */
function basculerVide(liste, corps, vide, total, affiches) {
  corps.closest(".tableau-donnees__conteneur").hidden = affiches === 0;
  vide.hidden = affiches > 0;
  vide.querySelector(".etat-vide__texte").textContent = TEXTES_VIDES[liste][total === 0 ? 0 : 1];
}

/** @param {Object[]} mesReservations */
function afficherReservations(mesReservations) {
  const triees = [...mesReservations].sort((a, b) => comparerChronologie(a, b, (r) => r.statutAffiche === "a-venir", (r) => r.trajet));
  const affichees = filtrerListe("reservations", triees);

  elMes.corpsReservations.replaceChildren(...affichees.map((r) => {
    const statut = r.statutAffiche;
    const actions = statut === "a-venir"
      ? [creerElement("button", { classe: "btn btn--danger btn--petit", attributs: { type: "button" }, dataset: { annuler: r.ref } }, [
        icone("fermer"), "Annuler", texteMasque(` la réservation ${libelleTrajet(r.trajet)} du ${formaterDate(r.trajet.date, "court")}`),
      ])]
      : [];
    return creerElement("tr", { classe: statut === "a-venir" ? "" : "tableau-donnees__ligne--inactive" }, [
      cellule("Référence", [creerElement("span", { classe: "reference", texte: r.ref })]),
      celluleTrajet(r.trajet, `avec ${r.trajet.conducteur}`),
      celluleDate(r.trajet),
      cellule("Places", String(r.places), "tableau-donnees__nombre"),
      cellule("Montant", formaterMontant(r.total), "tableau-donnees__nombre"),
      cellule("Statut", [badgeStatutReservation(statut)]),
      celluleActions(actions),
    ]);
  }));
  basculerVide("reservations", elMes.corpsReservations, elMes.videReservations, mesReservations.length, affichees.length);

  const aVenir = mesReservations.filter((r) => r.statutAffiche === "a-venir").length;
  elMes.compteurReservations.replaceChildren(String(aVenir), texteMasque(" à venir"));
}

/**
 * @param {Object[]} mesOffres
 * @param {Object[]} recues - Réservations reçues sur ces offres.
 */
function afficherOffres(mesOffres, recues) {
  const triees = [...mesOffres].sort((a, b) => comparerChronologie(a, b, (t) => ["publie", "complet"].includes(t.statutAffiche), (t) => t));
  const affichees = filtrerListe("offres", triees);

  elMes.corpsOffres.replaceChildren(...affichees.map((t) => {
    const statut = t.statutAffiche;
    const passagers = recues.filter((r) => r.trajetId === t.id && r.statut === "confirmee");
    const secondaire = passagers.length
      ? `Passagers : ${passagers.map((r) => `${r.prenom} ${r.nom} (${r.places})`).join(", ")}`
      : "Aucun passager";
    const modifiable = statut === "publie" || statut === "complet";
    const contexte = ` ${libelleTrajet(t)} du ${formaterDate(t.date, "court")}`;
    const actions = modifiable
      ? [
        creerElement("a", { classe: "btn btn--secondaire btn--petit", attributs: { href: `proposer.html?edit=${encodeURIComponent(t.id)}` } }, [icone("crayon"), "Modifier", texteMasque(contexte)]),
        creerElement("button", { classe: "btn btn--danger btn--petit", attributs: { type: "button" }, dataset: { retirer: t.id } }, [icone("corbeille"), "Retirer", texteMasque(contexte)]),
      ]
      : [];
    return creerElement("tr", { classe: modifiable ? "" : "tableau-donnees__ligne--inactive" }, [
      cellule("Référence", [creerElement("span", { classe: "reference", texte: t.ref })]),
      celluleTrajet(t, secondaire),
      celluleDate(t),
      cellule("Places", [
        creerElement("span", {}, [
          `${t.placesTotal - t.placesRestantes} / ${t.placesTotal}`,
          texteMasque(" réservées"),
          creerElement("span", { classe: "tableau-donnees__secondaire", texte: pluriel(t.placesRestantes, "restante") }),
        ]),
      ], "tableau-donnees__nombre"),
      cellule("Prix", [
        creerElement("span", {}, [
          formaterMontant(t.prix),
          creerElement("span", { classe: "tableau-donnees__secondaire", texte: "par place" }),
        ]),
      ], "tableau-donnees__nombre"),
      cellule("Statut", [badgeStatutTrajet(statut)]),
      celluleActions(actions),
    ]);
  }));
  basculerVide("offres", elMes.corpsOffres, elMes.videOffres, mesOffres.length, affichees.length);

  const aVenir = mesOffres.filter((t) => ["publie", "complet"].includes(t.statutAffiche)).length;
  elMes.compteurOffres.replaceChildren(String(aVenir), texteMasque(" à venir"));
}

/* --- Hypothèses (EF-MES-09) ---------------------------------------------------------------- */

function afficherHypotheses() {
  const valeurs = {
    facteurEmission: `${formaterNombre(HYPOTHESES.facteurEmission, 2)} kg de CO₂ par km`,
    consommation: `${formaterNombre(HYPOTHESES.consommation, 1)} L aux 100 km`,
    prixCarburant: `${formaterMontant(HYPOTHESES.prixCarburant)} le litre`,
    coutKm: `${formaterNombre(HYPOTHESES.coutKm, 3)} DT par km`,
  };
  document.querySelectorAll("[data-hypothese]").forEach((dd) => {
    dd.textContent = valeurs[dd.dataset.hypothese] || "—";
  });
  elMes.limites.replaceChildren(...HYPOTHESES.limites.map((texte) => creerElement("li", { texte })));
}

/* --- Rendu global et actions ---------------------------------------------------------------- */

/** Recalcule et réaffiche toute la page (EF-MES-08). */
function actualiserTableauDeBord() {
  const donnees = preparerDonnees();
  const indicateurs = calculerIndicateurs(donnees);
  afficherIndicateurs(indicateurs);
  const confirmees = [...donnees.mesReservations, ...donnees.recues].filter((r) => r.statut === "confirmee");
  dessinerHistogramme(co2ParMois(confirmees));
  dessinerRepartition(indicateurs);
  afficherReservations(donnees.mesReservations);
  afficherOffres(donnees.mesOffres, donnees.recues);
  afficherResumeExport(donnees);
}

/**
 * Annule une réservation après confirmation (RG-05, RG-10).
 * @param {string} ref
 * @param {HTMLElement} section - Section qui reprend le focus après l'action.
 */
async function demanderAnnulation(ref, section) {
  const reservation = preparerDonnees().mesReservations.find((r) => r.ref === ref);
  if (!reservation) {
    actualiserTableauDeBord();
    return;
  }
  const t = reservation.trajet;
  const confirme = await confirmer({
    titre: "Annuler cette réservation ?",
    message: `${libelleTrajet(t)}, ${formaterDate(t.date, "long")} à ${t.heure} · ${pluriel(reservation.places, "place")}. Les places seront rendues au conducteur. Cette action est définitive.`,
    libelleConfirmer: "Annuler la réservation",
    libelleAnnuler: "Garder ma réservation",
    danger: true,
  });
  if (!confirme) {
    return;
  }
  const resultat = annulerReservation(ref);
  actualiserTableauDeBord();
  section.focus();
  if (resultat.ok) {
    notifier(`${pluriel(reservation.places, "place rendue", "places rendues")} au conducteur. Indicateurs mis à jour.`, { type: "succes", titre: "Réservation annulée" });
  } else {
    notifier(resultat.message, { type: "erreur", titre: "Annulation impossible" });
  }
}

/**
 * Retire une offre après confirmation (RG-06, RG-07, RG-10).
 * @param {string} id
 * @param {HTMLElement} section
 */
async function demanderRetrait(id, section) {
  const donnees = preparerDonnees();
  const trajet = donnees.mesOffres.find((t) => t.id === id);
  if (!trajet) {
    actualiserTableauDeBord();
    return;
  }
  const liees = donnees.recues.filter((r) => r.trajetId === id && r.statut === "confirmee");
  const consequence = liees.length
    ? `${pluriel(liees.length, "réservation confirmée sera annulée", "réservations confirmées seront annulées")}.`
    : "Aucune réservation n'est concernée.";
  const confirme = await confirmer({
    titre: "Retirer ce trajet ?",
    message: `${libelleTrajet(trajet)}, ${formaterDate(trajet.date, "long")} à ${trajet.heure}. Le trajet quittera le catalogue. ${consequence}`,
    libelleConfirmer: "Retirer le trajet",
    libelleAnnuler: "Garder le trajet",
    danger: true,
  });
  if (!confirme) {
    return;
  }
  const resultat = retirerTrajet(id);
  actualiserTableauDeBord();
  section.focus();
  if (resultat.ok) {
    const detail = resultat.annulees ? ` ${pluriel(resultat.annulees, "réservation annulée", "réservations annulées")}.` : "";
    notifier(`Le trajet a quitté le catalogue.${detail}`, { type: "succes", titre: "Trajet retiré" });
  } else {
    notifier(resultat.message, { type: "erreur", titre: "Retrait impossible" });
  }
}

/** Remet le jeu de démonstration après confirmation (RG-10). */
async function demanderReinitialisation() {
  const confirme = await confirmer({
    titre: "Réinitialiser la démonstration ?",
    message: "Tous les trajets publiés, réservations et annulations faits dans ce navigateur seront remplacés par le jeu de données initial, et votre profil par le profil de démonstration.",
    libelleConfirmer: "Réinitialiser",
    libelleAnnuler: "Annuler",
    danger: true,
  });
  if (!confirme) {
    return;
  }
  filtres.reservations = "tous";
  filtres.offres = "tous";
  const ok = reinitialiserDemo();
  appliquerProfil(lireProfil());
  actualiserTableauDeBord();
  if (ok) {
    notifier("Le jeu de données initial est rechargé.", { type: "succes", titre: "Démonstration réinitialisée" });
  } else {
    notifier(messageRegle("stockage"), { type: "erreur" });
  }
}

/* --- Export de mes données (EF-MES-11) -------------------------------------------------- */

/** Identifie les fichiers JSON produits par l'export, pour une relecture future. */
const FORMAT_EXPORT = Object.freeze({ nom: "greenmobility-export", version: 1 });

/** Colonnes du fichier CSV des réservations, dans l'ordre. */
const COLONNES_CSV_RESERVATIONS = Object.freeze([
  "Référence", "Statut", "Départ", "Destination", "Date", "Heure", "Conducteur", "Point de rencontre",
  "Places", "Prix par place (DT)", "Total (DT)", "Distance (km)", "CO₂ évité (kg)", "Réservée le", "Annulée le",
]);

/**
 * Comparateur chronologique : du départ le plus ancien au plus lointain.
 * @param {(element: Object) => Object} trajetDe - Trajet associé à l'élément trié.
 * @returns {(a: Object, b: Object) => number}
 */
function parDateDeDepart(trajetDe) {
  return (a, b) => dateHeureTrajet(trajetDe(a)) - dateHeureTrajet(trajetDe(b));
}

/**
 * « 2026-12-05T18:30 » devient « 2026-12-05 18:30 », reconnu comme date par les tableurs.
 * @param {string|undefined} valeur
 * @returns {string|null}
 */
function horodatageTableur(valeur) {
  return valeur ? valeur.replace("T", " ") : null;
}

/**
 * CO₂ évité par une réservation, nul si elle est annulée (§7.2).
 * @param {Object} reservation - Réservation préparée (avec distance).
 * @returns {number} kg, arrondi à 0,1.
 */
function co2Reservation(reservation) {
  return reservation.statut === "confirmee" ? arrondir(calculerCO2(reservation.distance, reservation.places), 1) : 0;
}

/**
 * Contenu du fichier JSON. Seules les données de l'utilisateur sont exportées :
 * les passagers de ses offres n'apparaissent que par leur nom, sans e-mail ni téléphone.
 * @param {ReturnType<typeof preparerDonnees>} donnees
 * @returns {Object}
 */
function construireExportJSON(donnees) {
  const { mesReservations, mesOffres, recues } = donnees;
  const ind = calculerIndicateurs(donnees);
  const profil = lireProfil();

  return {
    format: FORMAT_EXPORT.nom,
    versionFormat: FORMAT_EXPORT.version,
    exporteLe: horodatage(),
    avertissement: "Données de démonstration enregistrées dans un navigateur : aucune réservation ni aucun paiement réel.",
    devise: "TND",
    utilisateur: {
      prenom: profil.prenom,
      nom: profil.nom,
      email: profil.email,
      telephone: profil.telephone,
      role: profil.role,
      photo: profil.photo || null,
    },
    indicateurs: {
      reservations: ind.nbReservations,
      trajetsProposes: ind.nbOffres,
      depenses: arrondir(ind.depenses, 3),
      economiesEstimees: arrondir(ind.economies, 3),
      fraisPartages: arrondir(ind.fraisPartages, 3),
      co2EviteKg: arrondir(ind.co2, 1),
      kmEvites: Math.round(ind.kmEvites),
    },
    reservations: [...mesReservations].sort(parDateDeDepart((r) => r.trajet)).map((r) => ({
      ref: r.ref,
      statut: r.statutAffiche,
      trajet: {
        ref: r.trajet.ref,
        depart: r.trajet.depart,
        destination: r.trajet.destination,
        date: r.trajet.date,
        heure: r.trajet.heure,
        pointRencontre: r.trajet.pointRencontre,
        conducteur: r.trajet.conducteur,
      },
      places: r.places,
      prixUnitaire: r.prixUnitaire,
      total: r.total,
      distanceKm: r.distance,
      co2EviteKg: co2Reservation(r),
      reserveeLe: r.creeLe,
      annuleeLe: r.annuleeLe || null,
    })),
    trajetsProposes: [...mesOffres].sort(parDateDeDepart((t) => t)).map((t) => ({
      ref: t.ref,
      statut: t.statutAffiche,
      depart: t.depart,
      destination: t.destination,
      date: t.date,
      heure: t.heure,
      pointRencontre: t.pointRencontre,
      prix: t.prix,
      placesTotal: t.placesTotal,
      placesReservees: t.placesTotal - t.placesRestantes,
      conditions: t.conditions || [],
      precisions: t.precisions || "",
      publieLe: t.creeLe,
      modifieLe: t.modifieLe || null,
      retireLe: t.retireLe || null,
      reservationsRecues: recues.filter((r) => r.trajetId === t.id).map((r) => ({
        ref: r.ref,
        passager: `${r.prenom} ${r.nom}`,
        places: r.places,
        total: r.total,
        statut: r.statutAffiche,
        reserveeLe: r.creeLe,
      })),
    })),
  };
}

/**
 * Contenu du fichier CSV : une ligne par réservation de l'utilisateur.
 * @param {ReturnType<typeof preparerDonnees>} donnees
 * @returns {string}
 */
function construireExportCSV({ mesReservations }) {
  const lignes = [...mesReservations].sort(parDateDeDepart((r) => r.trajet)).map((r) => [
    r.ref,
    STATUTS_RESERVATION[r.statutAffiche].libelle,
    r.trajet.depart,
    r.trajet.destination,
    r.trajet.date,
    r.trajet.heure,
    r.trajet.conducteur,
    r.trajet.pointRencontre,
    r.places,
    arrondir(r.prixUnitaire, 3),
    arrondir(r.total, 3),
    r.distance || null,
    co2Reservation(r),
    horodatageTableur(r.creeLe),
    horodatageTableur(r.annuleeLe),
  ]);
  return versCSV(COLONNES_CSV_RESERVATIONS, lignes);
}

/**
 * Résume le contenu de chaque fichier sous son bouton.
 * @param {ReturnType<typeof preparerDonnees>} donnees
 */
function afficherResumeExport({ mesReservations, mesOffres }) {
  const nbReservations = mesReservations.length;
  elMes.exportJsonContenu.textContent = `${pluriel(nbReservations, "réservation")} · ${pluriel(mesOffres.length, "trajet proposé", "trajets proposés")}`;
  elMes.exportCsvContenu.textContent = nbReservations
    ? `${pluriel(nbReservations, "réservation")}, une par ligne`
    : "Aucune réservation à exporter pour l'instant";
  elMes.btnExportCsv.disabled = nbReservations === 0;
}

/**
 * @param {string} contenu - « mes-donnees » ou « reservations ».
 * @param {string} extension
 * @returns {string} Nom daté, ex. greenmobility-mes-donnees-2026-12-07.json
 */
function nomFichierExport(contenu, extension) {
  return `greenmobility-${contenu}-${aujourdhuiISO()}.${extension}`;
}

/**
 * Relit les données puis télécharge le fichier demandé.
 * @param {"json"|"csv"} format
 */
function exporterDonnees(format) {
  const donnees = preparerDonnees();
  const fichier = format === "csv"
    ? { nom: nomFichierExport("reservations", "csv"), contenu: construireExportCSV(donnees), type: "text/csv;charset=utf-8" }
    : { nom: nomFichierExport("mes-donnees", "json"), contenu: `${JSON.stringify(construireExportJSON(donnees), null, 2)}\n`, type: "application/json;charset=utf-8" };

  if (telechargerFichier(fichier.nom, fichier.contenu, fichier.type)) {
    notifier(`Retrouvez « ${fichier.nom} » dans les téléchargements de votre navigateur.`, { type: "succes", titre: "Export prêt" });
  } else {
    notifier("Votre navigateur n'a pas pu créer le fichier. Réessayez avec une version récente de Chrome, Edge ou Firefox.", { type: "erreur", titre: "Export impossible" });
  }
}

/* --- Mon profil (EF-MES-12) ---------------------------------------------------------------- */

const elProfil = {
  formulaire: document.getElementById("form-profil"),
  erreurs: document.getElementById("profil-erreurs"),
  avatar: document.getElementById("profil-avatar"),
  resume: document.getElementById("profil-resume"),
  fichierPhoto: document.getElementById("profil-photo"),
  libellePhoto: document.getElementById("profil-photo-libelle"),
  btnRetirerPhoto: document.getElementById("btn-retirer-photo"),
};

const champsProfil = {
  prenom: document.getElementById("profil-prenom"),
  nom: document.getElementById("profil-nom"),
  email: document.getElementById("profil-email"),
  telephone: document.getElementById("profil-telephone"),
};

/** Vrai dès que le formulaire est modifié et pas encore enregistré. */
let profilModifie = false;

/** Mêmes règles et mêmes messages que le formulaire Réserver (§6.3). */
const validateurProfil = creerValidateur([
  {
    champ: champsProfil.prenom,
    libelle: "Prénom",
    verifier: () => (estNomValide(champsProfil.prenom.value) ? "" : "Saisissez votre prénom (2 à 50 lettres)."),
  },
  {
    champ: champsProfil.nom,
    libelle: "Nom",
    verifier: () => (estNomValide(champsProfil.nom.value) ? "" : "Saisissez votre nom (2 à 50 lettres)."),
  },
  {
    champ: champsProfil.email,
    libelle: "Adresse e-mail",
    verifier: () => (estEmailValide(champsProfil.email.value) ? "" : "Saisissez une adresse e-mail valide (ex. nom@domaine.tn)."),
  },
  {
    champ: champsProfil.telephone,
    libelle: "Téléphone",
    verifier: () => (estTelephoneValide(champsProfil.telephone.value) ? "" : "Saisissez un numéro tunisien à 8 chiffres."),
  },
]);

/** @returns {HTMLInputElement[]} Boutons radio du rôle. */
function radiosRole() {
  return Array.from(elProfil.formulaire.querySelectorAll('input[name="role"]'));
}

/**
 * Avatar (photo ou initiales), résumé « Prénom Nom · Rôle » et boutons de la photo.
 * @param {Profil} profil
 */
function afficherEnteteProfil(profil) {
  remplirAvatar(elProfil.avatar, nomComplet(profil), profil.photo);
  elProfil.resume.textContent = `${nomComplet(profil)} · ${ROLES[profil.role].libelle}`;
  elProfil.libellePhoto.textContent = profil.photo ? "Changer la photo" : "Ajouter une photo";
  elProfil.btnRetirerPhoto.hidden = !profil.photo;
}

/**
 * Message d'erreur sous la photo, lu aussi par les lecteurs d'écran.
 * @param {string} message
 */
function signalerErreurPhoto(message) {
  afficherErreurChamp(elProfil.fichierPhoto, message);
  annoncer(message);
}

/** Prépare la photo choisie (recadrage, réduction) puis l'enregistre aussitôt. */
async function changerPhoto() {
  const fichier = elProfil.fichierPhoto.files[0];
  if (!fichier) {
    return;
  }
  effacerErreurChamp(elProfil.fichierPhoto);
  const avait = Boolean(lireProfil().photo);
  const preparation = await preparerPhotoProfil(fichier);
  // Vidé pour qu'un nouveau choix du même fichier soit pris en compte.
  elProfil.fichierPhoto.value = "";
  if (!preparation.ok) {
    signalerErreurPhoto(preparation.message);
    return;
  }
  const resultat = enregistrerPhotoProfil(preparation.photo);
  if (!resultat.ok) {
    signalerErreurPhoto(resultat.message);
    return;
  }
  afficherEnteteProfil(resultat.profil);
  notifier("Elle apparaît sur votre profil et sur vos trajets proposés.", { type: "succes", titre: avait ? "Photo de profil changée" : "Photo de profil ajoutée" });
}

/** Retire la photo après confirmation : les initiales la remplacent. */
async function retirerPhoto() {
  const confirme = await confirmer({
    titre: "Retirer votre photo ?",
    message: "Vos initiales la remplaceront sur votre profil et sur vos trajets proposés.",
    libelleConfirmer: "Retirer la photo",
    libelleAnnuler: "Garder la photo",
    danger: true,
  });
  if (!confirme) {
    return;
  }
  const resultat = enregistrerPhotoProfil(null);
  if (!resultat.ok) {
    notifier(resultat.message, { type: "erreur", titre: "Photo non retirée" });
    return;
  }
  effacerErreurChamp(elProfil.fichierPhoto);
  afficherEnteteProfil(resultat.profil);
  // Le bouton « Retirer » disparaît : le focus passe au choix d'une nouvelle photo.
  elProfil.fichierPhoto.focus();
  notifier("Vos initiales s'affichent de nouveau.", { type: "info", titre: "Photo retirée" });
}

/**
 * Remplit le formulaire avec le profil enregistré et efface les erreurs.
 * @param {Profil} profil
 */
function remplirFormulaireProfil(profil) {
  champsProfil.prenom.value = profil.prenom;
  champsProfil.nom.value = profil.nom;
  champsProfil.email.value = profil.email;
  champsProfil.telephone.value = formaterTelephone(profil.telephone);
  radiosRole().forEach((radio) => {
    radio.checked = radio.value === profil.role;
  });
  validateurProfil.effacerTout();
  afficherResumeErreurs(elProfil.erreurs, []);
  profilModifie = false;
}

/**
 * Un conducteur voit ses trajets proposés avant ses réservations, dans la page
 * comme dans le menu latéral. Les deux listes restent affichées.
 * @param {string} role
 */
function ordonnerSelonRole(role) {
  const lienMenu = (id) => document.querySelector(`.menu-lateral__lien[href="#${id}"]`).parentElement;
  const paires = [
    [document.getElementById("reservations"), document.getElementById("offres")],
    [lienMenu("reservations"), lienMenu("offres")],
  ];
  for (const [reservations, offres] of paires) {
    const [premier, second] = role === "conducteur" ? [offres, reservations] : [reservations, offres];
    if (!(premier.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING)) {
      second.before(premier);
    }
  }
}

/**
 * Applique un profil à toute la page : section profil, en-tête du site, ordre des listes.
 * @param {Profil} profil
 */
function appliquerProfil(profil) {
  remplirFormulaireProfil(profil);
  afficherEnteteProfil(profil);
  appliquerRole(profil.role);
  ordonnerSelonRole(profil.role);
}

/**
 * Explique l'effet d'un changement de rôle.
 * @param {string} avant
 * @param {string} apres
 * @returns {string} "" si l'affichage ne change pas.
 */
function effetChangementRole(avant, apres) {
  if (avant === apres || (avant !== "conducteur" && apres !== "conducteur")) {
    return "";
  }
  return apres === "conducteur"
    ? "« Proposer un trajet » est mis en avant et vos trajets proposés s'affichent en premier."
    : "« Rechercher un trajet » est de nouveau mis en avant et vos réservations s'affichent en premier.";
}

/** Vérifie puis enregistre le profil. */
function envoyerProfil(evenement) {
  evenement.preventDefault();
  const erreurs = validateurProfil.validerTout();
  afficherResumeErreurs(elProfil.erreurs, erreurs);
  if (erreurs.length > 0) {
    erreurs[0].champ.focus();
    return;
  }

  const roleAvant = lireProfil().role;
  const radioCoche = radiosRole().find((radio) => radio.checked);
  const resultat = enregistrerProfil({
    prenom: champsProfil.prenom.value.trim().replace(/\s+/g, " "),
    nom: champsProfil.nom.value.trim().replace(/\s+/g, " "),
    email: champsProfil.email.value.trim(),
    telephone: telephoneCourt(champsProfil.telephone.value),
    role: radioCoche ? radioCoche.value : ROLE_PAR_DEFAUT,
  });
  if (!resultat.ok) {
    notifier(resultat.message, { type: "erreur", titre: "Profil non enregistré" });
    return;
  }

  appliquerProfil(resultat.profil);
  actualiserTableauDeBord();
  const details = [];
  if (resultat.offresMisesAJour > 0) {
    details.push(`${pluriel(resultat.offresMisesAJour, "offre à venir affiche", "offres à venir affichent")} vos nouvelles coordonnées.`);
  }
  const effetRole = effetChangementRole(roleAvant, resultat.profil.role);
  if (effetRole) {
    details.push(effetRole);
  }
  notifier(details.length ? details.join(" ") : "Vos prochaines réservations et annonces seront préremplies avec ces coordonnées.", { type: "succes", titre: "Profil enregistré" });
}

/* --- Menu latéral : section courante ---------------------------------------------------- */

function initialiserMenuLateral() {
  const liens = Array.from(document.querySelectorAll(".menu-lateral__lien"));
  const sections = liens.map((lien) => document.querySelector(lien.getAttribute("href"))).filter(Boolean);

  const activer = (id) => {
    liens.forEach((lien) => {
      if (lien.getAttribute("href") === `#${id}`) {
        lien.setAttribute("aria-current", "true");
        // Sur mobile, l'onglet actif reste visible dans la barre défilante.
        lien.scrollIntoView({ block: "nearest", inline: "nearest" });
      } else {
        lien.removeAttribute("aria-current");
      }
    });
  };

  liens.forEach((lien) => lien.addEventListener("click", () => activer(lien.getAttribute("href").slice(1))));
  activer(window.location.hash.slice(1) || sections[0].id);

  if ("IntersectionObserver" in window) {
    const observateur = new IntersectionObserver((entrees) => {
      const visibles = entrees.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (visibles.length) {
        activer(visibles[0].target.id);
      }
    }, { rootMargin: "-30% 0px -60% 0px" });
    sections.forEach((section) => observateur.observe(section));
  }
}

/* --- Initialisation ------------------------------------------------------------------------ */

function initialiserMesTrajets() {
  afficherHypotheses();
  // Le profil fixe l'ordre des listes avant que le menu latéral ne repère les sections.
  appliquerProfil(lireProfil());
  actualiserTableauDeBord();
  initialiserMenuLateral();

  // Filtres des deux listes.
  document.querySelectorAll("[data-filtres]").forEach((groupe) => {
    groupe.addEventListener("click", (evenement) => {
      const puce = evenement.target.closest(".puce");
      if (!puce) {
        return;
      }
      filtres[groupe.dataset.filtres] = puce.dataset.filtre;
      actualiserTableauDeBord();
    });
  });

  // Actions des tableaux (délégation : les lignes sont recréées à chaque rendu).
  document.getElementById("reservations").addEventListener("click", (evenement) => {
    const bouton = evenement.target.closest("[data-annuler]");
    if (bouton) {
      demanderAnnulation(bouton.dataset.annuler, document.getElementById("reservations"));
    }
  });
  document.getElementById("offres").addEventListener("click", (evenement) => {
    const bouton = evenement.target.closest("[data-retirer]");
    if (bouton) {
      demanderRetrait(bouton.dataset.retirer, document.getElementById("offres"));
    }
  });
  document.getElementById("btn-reinitialiser-demo").addEventListener("click", demanderReinitialisation);
  elMes.btnExportJson.addEventListener("click", () => exporterDonnees("json"));
  elMes.btnExportCsv.addEventListener("click", () => exporterDonnees("csv"));
  elProfil.formulaire.addEventListener("submit", envoyerProfil);
  elProfil.fichierPhoto.addEventListener("change", changerPhoto);
  elProfil.btnRetirerPhoto.addEventListener("click", retirerPhoto);
  elProfil.formulaire.addEventListener("input", () => {
    profilModifie = true;
  });

  // L'histogramme suit la largeur de sa zone ; les données d'un autre onglet sont reprises.
  let largeurPrecedente = elMes.graphiqueCO2.clientWidth;
  if ("ResizeObserver" in window) {
    new ResizeObserver(() => {
      const largeur = elMes.graphiqueCO2.clientWidth;
      if (Math.abs(largeur - largeurPrecedente) > 4) {
        largeurPrecedente = largeur;
        actualiserTableauDeBord();
      }
    }).observe(elMes.graphiqueCO2);
  }
  window.addEventListener("storage", actualiserTableauDeBord);
  // Profil changé dans un autre onglet : la saisie en cours n'est jamais écrasée.
  window.addEventListener("storage", (evenement) => {
    if (evenement.key !== CLES_STOCKAGE.profil && evenement.key !== null) {
      return;
    }
    const profil = lireProfil();
    afficherEnteteProfil(profil);
    ordonnerSelonRole(profil.role);
    if (!profilModifie) {
      remplirFormulaireProfil(profil);
    }
  });
}

initialiserMesTrajets();
