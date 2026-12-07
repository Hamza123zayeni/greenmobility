/**
 * GreenMobility — js/accueil.js
 * Page d'accueil (index.html).
 *
 * - Chiffres clés calculés à partir des données (EF-ACC-05), avec compteurs animés
 *   à l'apparition (désactivés si l'utilisateur réduit les animations).
 * - Carrousel des liaisons populaires (EF-ACC-04, EF-ACC-07) : défilement toutes
 *   les 5 s, pause au survol et au focus, bouton pause, flèches, points, clavier.
 * - Les 6 derniers trajets publiés (EF-ACC-06).
 * - Recherche rapide : listes de villes (ui.js) et date minimale.
 */
"use strict";

const DELAI_CARROUSEL_MS = 5000;
const NB_TRAJETS_RECENTS = 6;
const NB_LIAISONS_POPULAIRES = 6;
const reduireAnimations = window.matchMedia("(prefers-reduced-motion: reduce)");

/* --- Chiffres clés ----------------------------------------------------------- */

/**
 * Calcule les chiffres clés de la plateforme.
 * Le CO₂ évité compte toutes les places réservées sur les trajets publiés
 * (passés ou à venir), selon la formule d × F × places.
 * @param {Object[]} trajets
 * @returns {{trajets: number, places: number, co2: number}}
 */
function calculerChiffresCles(trajets) {
  const catalogue = trajets.filter((t) => estDansCatalogue(t));
  const co2 = trajets
    .filter((t) => t.statut === "publie")
    .reduce((somme, t) => somme + calculerCO2(distanceEntre(t.depart, t.destination) || 0, t.placesTotal - t.placesRestantes), 0);
  return {
    trajets: catalogue.length,
    places: catalogue.reduce((somme, t) => somme + t.placesRestantes, 0),
    co2,
  };
}

/**
 * Fait défiler un nombre de 0 à sa valeur finale (environ 1 s).
 * @param {HTMLElement} element
 * @param {number} valeur
 * @param {(v: number) => string} formater
 */
function animerCompteur(element, valeur, formater) {
  if (reduireAnimations.matches || valeur === 0) {
    element.textContent = formater(valeur);
    return;
  }
  const duree = 1000;
  const debut = performance.now();
  const etape = (instant) => {
    const progression = Math.min(1, (instant - debut) / duree);
    const adoucie = 1 - (1 - progression) ** 3;
    element.textContent = formater(progression < 1 ? valeur * adoucie : valeur);
    if (progression < 1) {
      window.requestAnimationFrame(etape);
    }
  };
  window.requestAnimationFrame(etape);
}

/**
 * Affiche les chiffres clés ; l'animation démarre quand la section devient visible.
 * @param {Object[]} trajets
 */
function afficherChiffresCles(trajets) {
  const chiffres = calculerChiffresCles(trajets);
  const formats = {
    trajets: (v) => formaterNombre(Math.round(v)),
    places: (v) => formaterNombre(Math.round(v)),
    co2: (v) => formaterCO2(v, 0),
  };
  const elements = Array.from(document.querySelectorAll("[data-chiffre]"));
  const lancer = () => elements.forEach((el) => animerCompteur(el, chiffres[el.dataset.chiffre], formats[el.dataset.chiffre]));

  const section = document.querySelector(".chiffres");
  if (!section || !("IntersectionObserver" in window)) {
    lancer();
    return;
  }
  const observateur = new IntersectionObserver((entrees) => {
    if (entrees.some((entree) => entree.isIntersecting)) {
      observateur.disconnect();
      lancer();
    }
  }, { threshold: 0.3 });
  observateur.observe(section);
}

/* --- Liaisons populaires et carrousel ------------------------------------------ */

/**
 * Regroupe les trajets du catalogue par liaison et garde les plus proposées.
 * @param {Object[]} trajets
 * @returns {Array<{depart: string, destination: string, nombre: number, prixMin: number}>}
 */
function calculerLiaisonsPopulaires(trajets) {
  const liaisons = new Map();
  for (const trajet of trajets.filter((t) => estDansCatalogue(t))) {
    const cle = `${trajet.depart}|${trajet.destination}`;
    const liaison = liaisons.get(cle) || { depart: trajet.depart, destination: trajet.destination, nombre: 0, prixMin: Infinity };
    liaison.nombre += 1;
    liaison.prixMin = Math.min(liaison.prixMin, trajet.prix);
    liaisons.set(cle, liaison);
  }
  return Array.from(liaisons.values())
    .sort((a, b) => b.nombre - a.nombre || a.prixMin - b.prixMin)
    .slice(0, NB_LIAISONS_POPULAIRES);
}

/**
 * Carte d'une liaison : lien vers le catalogue déjà filtré.
 * @param {{depart: string, destination: string, nombre: number, prixMin: number}} liaison
 * @returns {HTMLAnchorElement}
 */
function creerCartePopulaire(liaison) {
  const { distance, duree } = infosParcours(liaison);
  const parametres = new URLSearchParams({ depart: liaison.depart, destination: liaison.destination });
  const infos = [`dès ${formaterMontant(liaison.prixMin)}`];
  if (distance !== null) {
    infos.unshift(`${formaterNombre(distance)} km · environ ${formaterDuree(duree)}`);
  }
  const nombre = pluriel(liaison.nombre, "trajet");
  // Pas d'aria-label : le nom du lien est son texte visible (critère WCAG 2.5.3).
  return creerElement(
    "a",
    { classe: "carte-populaire", attributs: { href: `rechercher.html?${parametres}` } },
    [
      creerElement("span", { classe: "carte-populaire__haut" }, [
        creerElement("span", { classe: "carte-populaire__icone" }, [icone("route")]),
        creerBadge(nombre, "info"),
      ]),
      creerElement("span", { classe: "carte-populaire__trajet" }, [liaison.depart, icone("fleche-droite"), texteMasque(" vers "), liaison.destination]),
      creerElement("span", { classe: "carte-populaire__infos", texte: infos.join(" · ") }),
      creerElement("span", { classe: "carte-populaire__lien" }, ["Voir les trajets", icone("fleche-droite")]),
    ]
  );
}

/**
 * Active le carrousel : la piste se déplace d'une carte à la fois ; seules les
 * cartes visibles restent atteignables au clavier (inert sur les autres).
 * @param {Array<Object>} liaisons
 */
function initialiserCarrousel(liaisons) {
  const racine = document.getElementById("carrousel-populaires");
  const piste = document.getElementById("carrousel-piste");
  const zonePoints = document.getElementById("carrousel-points");
  const controles = document.querySelector(".carrousel__controles");
  const boutonPause = document.querySelector("[data-carrousel-pause]");
  const boutonPrecedent = document.querySelector("[data-carrousel-precedent]");
  const boutonSuivant = document.querySelector("[data-carrousel-suivant]");
  if (!racine || !piste) {
    return;
  }

  if (liaisons.length === 0) {
    controles.hidden = true;
    zonePoints.hidden = true;
    piste.replaceChildren(creerElement("p", { classe: "graphique__vide", texte: "Aucun trajet à venir pour le moment." }));
    return;
  }

  // Motif « carrousel » de l'APG : des groupes de diapositives, pas une liste.
  const diapos = liaisons.map((liaison, i) =>
    creerElement("div", {
      classe: "carrousel__diapo",
      attributs: { role: "group", "aria-roledescription": "diapositive", "aria-label": `${i + 1} sur ${liaisons.length}` },
    }, [creerCartePopulaire(liaison)])
  );
  piste.replaceChildren(...diapos);

  let index = 0;
  let enPause = reduireAnimations.matches; // pas de défilement automatique si les animations sont réduites
  let survol = false;
  let focusDedans = false;
  let nbPositions = 0;

  const parVue = () => Number.parseInt(getComputedStyle(racine).getPropertyValue("--par-vue"), 10) || 1;
  const indexMax = () => Math.max(0, diapos.length - parVue());

  function construirePoints() {
    const total = indexMax() + 1;
    if (total === nbPositions) {
      return;
    }
    nbPositions = total;
    zonePoints.replaceChildren(
      ...Array.from({ length: total }, (_, i) =>
        creerElement("button", { classe: "carrousel__point", attributs: { type: "button" }, dataset: { position: String(i) } }, [
          texteMasque(`Afficher la diapositive ${i + 1} sur ${total}`),
        ])
      )
    );
    zonePoints.hidden = total < 2;
    controles.hidden = total < 2;
  }

  function afficher() {
    construirePoints();
    index = Math.min(index, indexMax());
    const largeur = diapos[0].getBoundingClientRect().width;
    const ecart = Number.parseFloat(getComputedStyle(piste).columnGap) || 0;
    piste.style.transform = `translateX(${-index * (largeur + ecart)}px)`;
    const visibles = parVue();
    diapos.forEach((diapo, i) => {
      diapo.inert = i < index || i >= index + visibles;
    });
    zonePoints.querySelectorAll(".carrousel__point").forEach((point, i) => {
      if (i === index) {
        point.setAttribute("aria-current", "true");
      } else {
        point.removeAttribute("aria-current");
      }
    });
  }

  /** @param {number} nouvelIndex - Position demandée (boucle aux extrémités). */
  function allerA(nouvelIndex) {
    const max = indexMax();
    index = nouvelIndex > max ? 0 : nouvelIndex < 0 ? max : nouvelIndex;
    afficher();
  }

  function actualiserPause() {
    boutonPause.setAttribute("aria-pressed", String(enPause));
    boutonPause.querySelector(".icone").className = `icone icone--${enPause ? "lecture" : "pause"}`;
    // Annonce les changements de diapositive seulement quand le défilement est arrêté.
    piste.setAttribute("aria-live", enPause ? "polite" : "off");
  }

  boutonPause.addEventListener("click", () => {
    enPause = !enPause;
    actualiserPause();
  });
  boutonPrecedent.addEventListener("click", () => allerA(index - 1));
  boutonSuivant.addEventListener("click", () => allerA(index + 1));
  zonePoints.addEventListener("click", (evenement) => {
    const point = evenement.target.closest(".carrousel__point");
    if (point) {
      allerA(Number(point.dataset.position));
    }
  });

  racine.addEventListener("keydown", (evenement) => {
    if (evenement.key === "ArrowRight") {
      evenement.preventDefault();
      allerA(index + 1);
    } else if (evenement.key === "ArrowLeft") {
      evenement.preventDefault();
      allerA(index - 1);
    }
  });

  // Pause temporaire au survol et quand le focus est dans le carrousel ou ses boutons.
  for (const zone of [racine, controles]) {
    zone.addEventListener("mouseenter", () => { survol = true; });
    zone.addEventListener("mouseleave", () => { survol = false; });
    zone.addEventListener("focusin", () => { focusDedans = true; });
    zone.addEventListener("focusout", (evenement) => {
      if (!racine.contains(evenement.relatedTarget) && !controles.contains(evenement.relatedTarget)) {
        focusDedans = false;
      }
    });
  }

  window.setInterval(() => {
    if (!enPause && !survol && !focusDedans && !document.hidden && indexMax() > 0) {
      allerA(index + 1);
    }
  }, DELAI_CARROUSEL_MS);

  if ("ResizeObserver" in window) {
    new ResizeObserver(() => afficher()).observe(racine);
  } else {
    window.addEventListener("resize", afficher);
  }

  actualiserPause();
  afficher();
}

/* --- Trajets récents ------------------------------------------------------------ */

/**
 * Affiche les 6 derniers trajets publiés encore à venir.
 * @param {Object[]} trajets
 */
function afficherTrajetsRecents(trajets) {
  const liste = document.getElementById("liste-recents");
  const recents = trajets
    .filter((t) => estDansCatalogue(t))
    .sort((a, b) => b.creeLe.localeCompare(a.creeLe))
    .slice(0, NB_TRAJETS_RECENTS);

  if (recents.length === 0) {
    liste.replaceChildren(creerElement("li", { classe: "graphique__vide", texte: "Aucun trajet à venir pour le moment." }));
    return;
  }
  liste.replaceChildren(...recents.map((trajet) => creerElement("li", {}, [creerCarteTrajet(trajet, { mode: "accueil" })])));
}

/* --- Initialisation --------------------------------------------------------------- */

function initialiserAccueil() {
  const trajets = lireTrajets();
  const champDate = document.getElementById("rapide-date");
  if (champDate) {
    champDate.min = aujourdhuiISO();
  }
  afficherChiffresCles(trajets);
  initialiserCarrousel(calculerLiaisonsPopulaires(trajets));
  afficherTrajetsRecents(trajets);
}

initialiserAccueil();
