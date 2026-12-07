/**
 * GreenMobility — js/recherche.js
 * Page Rechercher un trajet (rechercher.html).
 *
 * - Catalogue : trajets publiés et à venir (EF-REC-01, EF-REC-10).
 * - Recherche instantanée sur villes et conducteur, sans majuscules ni accents (EF-REC-03).
 * - Filtres combinés en un seul Array.filter() (EF-REC-04) et tri par Array.sort() (EF-REC-05).
 * - Compteur annoncé (EF-REC-06), état « Aucun trajet trouvé » (EF-REC-07),
 *   réinitialisation (EF-REC-08), filtres lus dans l'URL ?depart=…&destination=…&date=….
 * - Fiche détaillée dans une modale <dialog> (EF-REC-09).
 */
"use strict";

const PRIX_MAX_FILTRE = 60;

/** Options de tri et fonctions de comparaison associées. */
const TRIS = Object.freeze({
  "date-asc": { libelle: "Date la plus proche", comparer: (a, b) => dateHeureTrajet(a) - dateHeureTrajet(b) },
  "date-desc": { libelle: "Date la plus lointaine", comparer: (a, b) => dateHeureTrajet(b) - dateHeureTrajet(a) },
  "prix-asc": { libelle: "Prix croissant", comparer: (a, b) => a.prix - b.prix || dateHeureTrajet(a) - dateHeureTrajet(b) },
  "prix-desc": { libelle: "Prix décroissant", comparer: (a, b) => b.prix - a.prix || dateHeureTrajet(a) - dateHeureTrajet(b) },
});
const TRI_PAR_DEFAUT = "date-asc";

/** Éléments de la page. */
const elRecherche = {
  saisie: document.getElementById("champ-recherche"),
  date: document.getElementById("filtre-date"),
  prix: document.getElementById("filtre-prix"),
  prixValeur: document.getElementById("filtre-prix-valeur"),
  basculer: document.querySelector(".filtres__basculer"),
  liste: document.getElementById("liste-trajets"),
  compteur: document.getElementById("compteur-resultats"),
  vide: document.getElementById("etat-vide"),
  modale: document.getElementById("modale-trajet"),
  modaleTitre: document.getElementById("modale-trajet-titre"),
  modaleCorps: document.getElementById("modale-trajet-corps"),
  modaleAction: document.getElementById("modale-trajet-reserver"),
};

/** Catalogue courant (relu à chaque changement des données). */
let catalogue = [];
/** Listes déroulantes personnalisées. */
let listeDepart;
let listeDestination;
let listeTri;

/* --- Filtrage et tri -------------------------------------------------------------- */

/**
 * Critères saisis par l'utilisateur.
 * @returns {{texte: string, depart: string, destination: string, date: string, prixMax: number, tri: string}}
 */
function lireCriteres() {
  return {
    texte: normaliserTexte(elRecherche.saisie.value),
    depart: listeDepart.getValeur(),
    destination: listeDestination.getValeur(),
    date: elRecherche.date.value,
    prixMax: Number(elRecherche.prix.value),
    tri: listeTri.getValeur(),
  };
}

/**
 * Applique tous les critères en un seul passage, puis trie.
 * @param {Object[]} trajets
 * @param {ReturnType<typeof lireCriteres>} criteres
 * @returns {Object[]}
 */
function filtrerTrajets(trajets, criteres) {
  return trajets
    .filter((t) =>
      (!criteres.texte || normaliserTexte(`${t.depart} ${t.destination} ${t.conducteur}`).includes(criteres.texte))
      && (!criteres.depart || t.depart === criteres.depart)
      && (!criteres.destination || t.destination === criteres.destination)
      && (!criteres.date || t.date === criteres.date)
      && t.prix <= criteres.prixMax
    )
    .sort(TRIS[criteres.tri].comparer);
}

/** @param {ReturnType<typeof lireCriteres>} criteres @returns {number} Nombre de filtres actifs. */
function compterFiltresActifs(criteres) {
  return [criteres.depart, criteres.destination, criteres.date, criteres.prixMax < PRIX_MAX_FILTRE].filter(Boolean).length;
}

/* --- Affichage ------------------------------------------------------------------------ */

/** Recalcule et affiche les résultats. */
function afficherResultats() {
  const criteres = lireCriteres();
  const resultats = filtrerTrajets(catalogue, criteres);

  elRecherche.liste.replaceChildren(
    ...resultats.map((trajet) => creerElement("li", {}, [creerCarteTrajet(trajet, { mode: "catalogue" })]))
  );
  elRecherche.liste.hidden = resultats.length === 0;
  elRecherche.vide.hidden = resultats.length > 0;

  const nombre = resultats.length;
  if (nombre === 0) {
    elRecherche.compteur.textContent = "Aucun trajet trouvé";
  } else if (nombre === catalogue.length) {
    elRecherche.compteur.textContent = pluriel(nombre, "trajet disponible", "trajets disponibles");
  } else {
    elRecherche.compteur.textContent = `${pluriel(nombre, "trajet trouvé", "trajets trouvés")} sur ${catalogue.length}`;
  }

  // Le bouton des filtres (mobile) indique combien de filtres sont actifs.
  const actifs = compterFiltresActifs(criteres);
  const libelleFerme = actifs ? `Afficher les filtres (${actifs})` : "Afficher les filtres";
  elRecherche.basculer.dataset.libelleFerme = libelleFerme;
  if (elRecherche.basculer.getAttribute("aria-expanded") !== "true") {
    elRecherche.basculer.textContent = libelleFerme;
  }
}

/** Affiche la valeur du curseur de prix. */
function afficherPrixMax() {
  elRecherche.prixValeur.textContent = `${elRecherche.prix.value} DT`;
  actualiserCurseur(elRecherche.prix);
}

/** Remet recherche, filtres et tri à leur état initial (EF-REC-08). */
function reinitialiserFiltres() {
  elRecherche.saisie.value = "";
  listeDepart.setValeur("");
  listeDestination.setValeur("");
  elRecherche.date.value = "";
  elRecherche.prix.value = String(PRIX_MAX_FILTRE);
  listeTri.setValeur(TRI_PAR_DEFAUT);
  afficherPrixMax();
  afficherResultats();
}

/* --- Fiche détaillée ------------------------------------------------------------------- */

/**
 * Ouvre la fiche d'un trajet dans la modale.
 * @param {string} id
 * @param {HTMLElement} declencheur
 */
function ouvrirFiche(id, declencheur) {
  const trajet = lireTrajets().find((t) => t.id === id);
  if (!trajet) {
    notifier("Ce trajet n'est plus disponible.", { type: "erreur" });
    actualiserCatalogue();
    return;
  }
  elRecherche.modaleTitre.textContent = libelleTrajet(trajet);
  elRecherche.modaleCorps.replaceChildren(creerDetailsTrajet(trajet));

  const action = elRecherche.modaleAction;
  const blocage = blocageReservation(trajet);
  action.className = "btn btn--primaire";
  action.removeAttribute("aria-disabled");
  if (blocage === "auteur") {
    action.textContent = "Modifier mon trajet";
    action.href = `proposer.html?edit=${encodeURIComponent(trajet.id)}`;
  } else if (blocage) {
    action.textContent = blocage === "complet" ? "Trajet complet" : "Réservation impossible";
    action.removeAttribute("href");
    action.setAttribute("aria-disabled", "true");
  } else {
    action.textContent = "Réserver ce trajet";
    action.href = `reserver.html?id=${encodeURIComponent(trajet.id)}`;
  }
  ouvrirModale(elRecherche.modale, declencheur);
}

/* --- Initialisation --------------------------------------------------------------------- */

/** Relit les trajets du catalogue puis réaffiche. */
function actualiserCatalogue() {
  catalogue = lireTrajets().filter((t) => estDansCatalogue(t));
  afficherResultats();
}

/** Applique les filtres transmis dans l'adresse (?depart=…&destination=…&date=…). */
function appliquerParametresURL() {
  const depart = lireParametreURL("depart");
  const destination = lireParametreURL("destination");
  const date = lireParametreURL("date");
  if (VILLES.includes(depart)) {
    listeDepart.setValeur(depart);
  }
  if (VILLES.includes(destination)) {
    listeDestination.setValeur(destination);
  }
  if (isoVersDate(date)) {
    elRecherche.date.value = date;
  }
}

function initialiserRecherche() {
  const optionsVilles = [{ valeur: "", libelle: "Toutes les villes" }, ...VILLES.map((v) => ({ valeur: v, libelle: v }))];
  listeDepart = creerDropdown(document.getElementById("filtre-depart"), { options: optionsVilles, onChange: afficherResultats });
  listeDestination = creerDropdown(document.getElementById("filtre-destination"), { options: optionsVilles, onChange: afficherResultats });
  listeTri = creerDropdown(document.getElementById("tri"), {
    options: Object.entries(TRIS).map(([valeur, tri]) => ({ valeur, libelle: tri.libelle })),
    valeur: TRI_PAR_DEFAUT,
    onChange: afficherResultats,
  });

  elRecherche.date.min = aujourdhuiISO();
  elRecherche.prix.max = String(PRIX_MAX_FILTRE);
  appliquerParametresURL();
  afficherPrixMax();

  elRecherche.saisie.addEventListener("input", afficherResultats);
  elRecherche.date.addEventListener("input", afficherResultats);
  elRecherche.prix.addEventListener("input", () => {
    afficherPrixMax();
    afficherResultats();
  });
  document.getElementById("filtres-corps").addEventListener("submit", (evenement) => evenement.preventDefault());
  document.getElementById("btn-reinitialiser").addEventListener("click", () => {
    reinitialiserFiltres();
    annoncer("Filtres réinitialisés.");
  });
  document.getElementById("btn-vide-reinitialiser").addEventListener("click", () => {
    reinitialiserFiltres();
    elRecherche.saisie.focus();
  });

  elRecherche.liste.addEventListener("click", (evenement) => {
    const bouton = evenement.target.closest("[data-details]");
    if (bouton) {
      ouvrirFiche(bouton.dataset.details, bouton);
    }
  });

  // Données modifiées dans un autre onglet : le catalogue se met à jour.
  window.addEventListener("storage", actualiserCatalogue);

  actualiserCatalogue();
}

initialiserRecherche();
