/**
 * GreenMobility — js/proposer.js
 * Page Proposer un trajet (proposer.html).
 *
 * - Étape 1 : saisie validée champ par champ (§6.2, EF-PRO-02), aperçu en direct
 *   et prix conseillé (valeur ajoutée).
 * - Étape 2 : récapitulatif avec « Modifier » et « Confirmer la publication » (EF-PRO-03).
 * - Étape 3 : confirmation avec référence GM-OFF-AAAAMMJJ-XXXX (EF-PRO-04, EF-PRO-05).
 * - Mode modification : proposer.html?edit=ID, réservé aux trajets de l'auteur
 *   simulé « moi » (EF-PRO-06, RG-06, RG-08).
 * - Nouvelle offre : nom et adresse préremplis avec le profil (EF-MES-12).
 */
"use strict";

const PLACES_MAX = 4;
const PRIX_MIN = 1;
const PRIX_MAX = 60;
const PRECISIONS_MAX = 300;
const JOURS_MAX = 90;

const elProposer = {
  titrePage: document.getElementById("titre-page"),
  introPage: document.getElementById("intro-page"),
  alerteEdition: document.getElementById("alerte-edition"),
  noteProfil: document.getElementById("note-profil"),
  etapes: Array.from(document.querySelectorAll(".etapes__etape")),
  indicateurEtapes: document.querySelector(".etapes"),
  sectionSaisie: document.getElementById("etape-saisie"),
  sectionRecap: document.getElementById("etape-recap"),
  sectionConfirmation: document.getElementById("etape-confirmation"),
  formulaire: document.getElementById("form-trajet"),
  resume: document.getElementById("resume-erreurs"),
  compteur: document.getElementById("precisions-compteur"),
  aidePlaces: document.getElementById("places-aide"),
  recapListe: document.getElementById("recap-liste"),
  btnModifier: document.getElementById("btn-modifier"),
  btnPublier: document.getElementById("btn-publier"),
  btnPublierLibelle: document.getElementById("btn-publier-libelle"),
  confirmationTitre: document.getElementById("confirmation-titre"),
  confirmationReference: document.getElementById("confirmation-reference"),
  confirmationTexte: document.getElementById("confirmation-texte"),
  btnNouveau: document.getElementById("btn-nouveau"),
  apercu: document.getElementById("apercu-carte"),
  prixConseille: document.getElementById("prix-conseille"),
  btnPrixConseille: document.getElementById("btn-prix-conseille"),
};

const champs = {
  nom: document.getElementById("nom"),
  email: document.getElementById("email"),
  depart: document.getElementById("depart"),
  destination: document.getElementById("destination"),
  date: document.getElementById("date"),
  heure: document.getElementById("heure"),
  pointRencontre: document.getElementById("point-rencontre"),
  places: document.getElementById("places"),
  prix: document.getElementById("prix"),
  precisions: document.getElementById("precisions"),
};

/** Trajet en cours de modification (mode ?edit=ID), sinon null. */
let trajetEdite = null;
/** Places déjà réservées sur le trajet modifié (RG-08). */
let placesReservees = 0;
/** Empêche une double publication. */
let publicationEnCours = false;

/* --- Règles de validation (§6.2) -------------------------------------------------- */

/** @returns {string} Date AAAA-MM-JJ si la saisie est valide, sinon "". */
function dateSaisie() {
  return isoVersDate(champs.date.value) ? champs.date.value : "";
}

const validateur = creerValidateur([
  {
    champ: champs.nom,
    libelle: "Nom du conducteur",
    verifier: () => (estNomValide(champs.nom.value) ? "" : "Saisissez un nom de 2 à 50 lettres."),
  },
  {
    champ: champs.email,
    libelle: "Adresse e-mail",
    verifier: () => (estEmailValide(champs.email.value) ? "" : "Saisissez une adresse e-mail valide (ex. nom@domaine.tn)."),
  },
  {
    champ: champs.depart,
    libelle: "Ville de départ",
    verifier: () => (VILLES.includes(champs.depart.value) ? "" : "Choisissez une ville de départ."),
  },
  {
    champ: champs.destination,
    libelle: "Destination",
    verifier: () => {
      if (!VILLES.includes(champs.destination.value)) {
        return "Choisissez une ville de destination.";
      }
      return champs.destination.value === champs.depart.value ? "La destination doit être différente du départ." : "";
    },
  },
  {
    champ: champs.date,
    libelle: "Date de départ",
    verifier: () => {
      const date = dateSaisie();
      const aujourdhui = aujourdhuiISO();
      const valide = date && date >= aujourdhui && date <= ajouterJoursISO(aujourdhui, JOURS_MAX);
      return valide ? "" : "Choisissez une date future, dans les 3 prochains mois.";
    },
  },
  {
    champ: champs.heure,
    libelle: "Heure de départ",
    verifier: () => {
      if (!/^\d{2}:\d{2}$/.test(champs.heure.value)) {
        return "Indiquez l'heure de départ.";
      }
      const depart = isoVersDate(dateSaisie(), champs.heure.value);
      const dansUneHeure = new Date(Date.now() + 60 * 60 * 1000);
      return depart && depart < dansUneHeure ? "Le départ doit avoir lieu au moins 1 h après maintenant." : "";
    },
  },
  {
    champ: champs.pointRencontre,
    libelle: "Point de rencontre",
    verifier: () => {
      const longueur = champs.pointRencontre.value.trim().length;
      return longueur >= 3 && longueur <= 100 ? "" : "Indiquez un point de rencontre (3 à 100 caractères).";
    },
  },
  {
    champ: champs.places,
    libelle: "Nombre de places",
    verifier: () => {
      const places = lireNombre(champs.places.value);
      if (!Number.isInteger(places) || places < 1 || places > PLACES_MAX) {
        return "Proposez entre 1 et 4 places.";
      }
      if (places < placesReservees) {
        return `${pluriel(placesReservees, "place est déjà réservée", "places sont déjà réservées")} : proposez-en au moins ${placesReservees}.`;
      }
      return "";
    },
  },
  {
    champ: champs.prix,
    libelle: "Prix par place",
    verifier: () => {
      const prix = lireNombre(champs.prix.value);
      if (!Number.isFinite(prix) || prix < PRIX_MIN || prix > PRIX_MAX) {
        return "Le prix doit être compris entre 1 et 60 TND.";
      }
      return Number.isInteger(prix * 2) ? "" : "Le prix se fixe par pas de 0,5 TND (ex. 12 ou 12,5).";
    },
  },
  {
    champ: champs.precisions,
    libelle: "Précisions utiles",
    verifier: () => (champs.precisions.value.length <= PRECISIONS_MAX ? "" : "300 caractères maximum."),
  },
]);

/** @returns {SaisieTrajet} Valeurs du formulaire, nettoyées. */
function lireSaisie() {
  return {
    conducteur: champs.nom.value.trim().replace(/\s+/g, " "),
    email: champs.email.value.trim(),
    depart: champs.depart.value,
    destination: champs.destination.value,
    date: champs.date.value,
    heure: champs.heure.value,
    pointRencontre: champs.pointRencontre.value.trim().replace(/\s+/g, " "),
    placesTotal: lireNombre(champs.places.value),
    prix: lireNombre(champs.prix.value),
    precisions: champs.precisions.value.trim(),
  };
}

/* --- Aperçu en direct et prix conseillé ----------------------------------------------- */

function actualiserApercu() {
  const saisie = lireSaisie();
  const places = Number.isInteger(saisie.placesTotal) ? borner(saisie.placesTotal, 0, PLACES_MAX) : 0;
  elProposer.apercu.replaceChildren(
    creerCarteTrajet({
      depart: saisie.depart,
      destination: saisie.destination,
      date: dateSaisie(),
      heure: saisie.heure,
      prix: Number.isFinite(saisie.prix) && saisie.prix > 0 ? saisie.prix : Number.NaN,
      conducteur: saisie.conducteur,
      placesTotal: places,
      placesRestantes: places,
      auteur: "moi",
    }, { mode: "apercu" })
  );

  const distance = saisie.depart !== saisie.destination ? distanceEntre(saisie.depart, saisie.destination) : null;
  if (distance === null) {
    elProposer.prixConseille.textContent = "Choisissez un départ et une destination différents";
    elProposer.prixConseille.classList.add("apercu__conseil-valeur--vide");
    elProposer.btnPrixConseille.hidden = true;
    return;
  }
  const conseil = prixConseille(distance);
  elProposer.prixConseille.textContent = formaterMontant(conseil);
  elProposer.prixConseille.classList.remove("apercu__conseil-valeur--vide");
  elProposer.btnPrixConseille.hidden = false;
  elProposer.btnPrixConseille.dataset.prix = String(conseil);
}

function actualiserCompteur() {
  const longueur = champs.precisions.value.length;
  elProposer.compteur.textContent = `${longueur} / ${PRECISIONS_MAX}`;
  elProposer.compteur.classList.toggle("champ__compteur--limite", longueur >= PRECISIONS_MAX - 30);
}

/* --- Étapes ------------------------------------------------------------------------- */

/**
 * Affiche une étape et met à jour l'indicateur.
 * @param {1|2|3} numero
 * @param {HTMLElement} [cibleFocus] - Élément qui reçoit le focus.
 */
function afficherEtape(numero, cibleFocus) {
  elProposer.sectionSaisie.hidden = numero !== 1;
  elProposer.sectionRecap.hidden = numero !== 2;
  elProposer.sectionConfirmation.hidden = numero !== 3;
  elProposer.etapes.forEach((etape, i) => {
    const rang = i + 1;
    if (rang === numero) {
      etape.setAttribute("aria-current", "step");
    } else {
      etape.removeAttribute("aria-current");
    }
    etape.classList.toggle("etapes__etape--terminee", rang < numero);
  });
  elProposer.indicateurEtapes.scrollIntoView({ block: "start" });
  if (cibleFocus) {
    cibleFocus.focus({ preventScroll: true });
  }
}

/**
 * Ligne du récapitulatif.
 * @param {string} terme
 * @param {string} definition
 * @returns {HTMLDivElement}
 */
function ligneDefinition(terme, definition) {
  return creerElement("div", {}, [creerElement("dt", { texte: terme }), creerElement("dd", { texte: definition })]);
}

/** Construit le récapitulatif de l'étape 2. */
function afficherRecapitulatif() {
  const saisie = lireSaisie();
  const { distance, duree, arrivee } = infosParcours(saisie);
  const lignes = [
    ligneDefinition("Conducteur", saisie.conducteur),
    ligneDefinition("Adresse e-mail", saisie.email),
    ligneDefinition("Trajet", libelleTrajet(saisie)),
    ligneDefinition("Date", formaterDate(saisie.date, "long")),
    ligneDefinition("Heure de départ", saisie.heure),
  ];
  if (distance !== null) {
    lignes.push(
      ligneDefinition("Arrivée estimée", `${arrivee.heure}${arrivee.joursEnPlus ? " (le lendemain)" : ""}`),
      ligneDefinition("Distance et durée", `${formaterNombre(distance)} km · environ ${formaterDuree(duree)}`)
    );
  }
  lignes.push(
    ligneDefinition("Point de rencontre", saisie.pointRencontre),
    ligneDefinition("Places proposées", pluriel(saisie.placesTotal, "place")),
    ligneDefinition("Prix par place", formaterMontant(saisie.prix)),
    ligneDefinition("Précisions", saisie.precisions || "Aucune")
  );
  if (distance !== null) {
    lignes.push(ligneDefinition("CO₂ évité si complet", `${formaterCO2(calculerCO2(distance, saisie.placesTotal))} (estimation)`));
  }
  elProposer.recapListe.replaceChildren(...lignes);
}

/* --- Envoi et publication ------------------------------------------------------------ */

/** Étape 1 → 2 : tout vérifier, puis afficher le récapitulatif. */
function verifierFormulaire(evenement) {
  evenement.preventDefault();
  const erreurs = validateur.validerTout();
  afficherResumeErreurs(elProposer.resume, erreurs);
  if (erreurs.length > 0) {
    erreurs[0].champ.focus();
    return;
  }
  afficherRecapitulatif();
  afficherEtape(2, elProposer.sectionRecap);
}

/** Étape 2 → 3 : enregistre l'offre (création ou modification). */
function publier() {
  if (publicationEnCours) {
    return;
  }
  publicationEnCours = true;
  etatChargement(elProposer.btnPublier, true);

  const saisie = lireSaisie();
  const resultat = trajetEdite ? modifierTrajet(trajetEdite.id, saisie) : publierTrajet(saisie);

  etatChargement(elProposer.btnPublier, false);
  publicationEnCours = false;

  if (!resultat.ok) {
    notifier(resultat.message, { type: "erreur", titre: "Publication impossible" });
    if (resultat.code === "places-reservees") {
      afficherEtape(1, champs.places);
      afficherErreurChamp(champs.places, resultat.message);
    }
    return;
  }

  const trajet = resultat.trajet;
  elProposer.confirmationTitre.textContent = trajetEdite ? "Votre trajet est modifié" : "Votre trajet est publié";
  elProposer.confirmationReference.textContent = trajet.ref;
  elProposer.confirmationTexte.textContent =
    `${libelleTrajet(trajet)}, ${formaterDate(trajet.date, "long")} à ${trajet.heure} · `
    + `${pluriel(trajet.placesTotal, "place")} à ${formaterMontant(trajet.prix)}. `
    + "Il est visible dès maintenant dans le catalogue et dans « Mes trajets ».";
  afficherEtape(3, elProposer.sectionConfirmation);
  if (trajetEdite) {
    trajetEdite = trajet;
  }
}

/** Remet le formulaire à zéro pour une nouvelle offre. */
function nouvelleOffre() {
  if (trajetEdite) {
    window.location.href = "proposer.html";
    return;
  }
  elProposer.formulaire.reset();
  preremplirConducteur();
  champs.places.value = "1";
  validateur.effacerTout();
  afficherResumeErreurs(elProposer.resume, []);
  actualiserStepper(champs.places);
  actualiserCompteur();
  actualiserApercu();
  afficherEtape(1, champs.nom);
}

/**
 * Nouvelle offre : nom et adresse repris du profil (EF-MES-12), sans écraser une
 * valeur déjà présente. En modification, les valeurs du trajet sont gardées.
 */
function preremplirConducteur() {
  const profil = lireProfil();
  let prerempli = false;
  for (const [champ, valeur] of [[champs.nom, nomComplet(profil)], [champs.email, profil.email]]) {
    if (champ.value === "") {
      champ.value = valeur;
      prerempli = true;
    }
  }
  elProposer.noteProfil.hidden = !prerempli;
}

/* --- Mode modification (?edit=ID) ----------------------------------------------------- */

/**
 * Affiche un message dans l'alerte du mode modification.
 * @param {"info"|"alerte"} type
 * @param {Array<Node|string>} contenu
 */
function afficherAlerteEdition(type, contenu) {
  const alerte = elProposer.alerteEdition;
  alerte.className = `alerte alerte--${type}`;
  alerte.replaceChildren(creerElement("div", { classe: "alerte__contenu" }, contenu));
  alerte.hidden = false;
}

/** Prépare le formulaire pour modifier un trajet de l'utilisateur. */
function initialiserModification(id) {
  const trajet = lireTrajets().find((t) => t.id === id);
  const blocage = blocageModification(trajet);
  if (blocage) {
    afficherAlerteEdition("alerte", [
      creerElement("p", { classe: "alerte__titre", texte: "Modification impossible" }),
      creerElement("p", { texte: `${messageRegle(blocage)} Vous pouvez proposer un nouveau trajet ci-dessous.` }),
    ]);
    return;
  }

  trajetEdite = trajet;
  placesReservees = trajet.placesTotal - trajet.placesRestantes;

  champs.nom.value = trajet.conducteur;
  champs.email.value = trajet.email;
  champs.depart.value = trajet.depart;
  champs.destination.value = trajet.destination;
  champs.date.value = trajet.date;
  champs.heure.value = trajet.heure;
  champs.pointRencontre.value = trajet.pointRencontre;
  champs.places.value = String(trajet.placesTotal);
  champs.prix.value = String(trajet.prix);
  champs.precisions.value = trajet.precisions || "";

  // RG-08 : impossible de descendre sous les places déjà réservées.
  champs.places.min = String(Math.max(1, placesReservees));
  if (placesReservees > 0) {
    elProposer.aidePlaces.textContent = `De ${Math.max(1, placesReservees)} à 4 places : ${pluriel(placesReservees, "place est déjà réservée", "places sont déjà réservées")}.`;
  }

  document.title = "Modifier mon trajet — GreenMobility";
  elProposer.titrePage.textContent = "Modifier mon trajet";
  elProposer.introPage.textContent = "Corrigez les informations de votre offre, vérifiez le récapitulatif puis enregistrez.";
  elProposer.btnPublierLibelle.textContent = "Enregistrer les modifications";
  afficherAlerteEdition("info", [
    creerElement("p", { classe: "alerte__titre" }, ["Modification de l'offre ", creerElement("span", { classe: "reference", texte: trajet.ref })]),
    creerElement("p", {
      texte: placesReservees > 0
        ? `${libelleTrajet(trajet)} : ${pluriel(placesReservees, "place est déjà réservée", "places sont déjà réservées")}. Les passagers gardent le prix qu'ils ont réservé.`
        : `${libelleTrajet(trajet)} : aucune place n'est encore réservée.`,
    }),
  ]);
}

/* --- Initialisation --------------------------------------------------------------------- */

function initialiserProposer() {
  const aujourdhui = aujourdhuiISO();
  champs.date.min = aujourdhui;
  champs.date.max = ajouterJoursISO(aujourdhui, JOURS_MAX);

  const idEdition = lireParametreURL("edit");
  if (idEdition) {
    initialiserModification(idEdition);
  }
  if (!trajetEdite) {
    preremplirConducteur();
  }

  elProposer.formulaire.addEventListener("submit", verifierFormulaire);
  elProposer.formulaire.addEventListener("input", actualiserApercu);
  elProposer.formulaire.addEventListener("change", actualiserApercu);
  champs.precisions.addEventListener("input", actualiserCompteur);

  // Champs liés : la destination dépend du départ, l'heure dépend de la date.
  champs.depart.addEventListener("change", () => {
    if (champs.destination.value) {
      validateur.validerChamp(champs.destination);
    }
  });
  champs.date.addEventListener("change", () => {
    if (champs.heure.value) {
      validateur.validerChamp(champs.heure);
    }
  });

  elProposer.btnPrixConseille.addEventListener("click", () => {
    champs.prix.value = elProposer.btnPrixConseille.dataset.prix;
    validateur.validerChamp(champs.prix);
    actualiserApercu();
    annoncer(`Prix conseillé appliqué : ${formaterMontant(Number(champs.prix.value))} par place.`);
  });

  elProposer.btnModifier.addEventListener("click", () => afficherEtape(1, champs.nom));
  elProposer.btnPublier.addEventListener("click", publier);
  elProposer.btnNouveau.addEventListener("click", nouvelleOffre);

  actualiserStepper(champs.places);
  actualiserCompteur();
  actualiserApercu();
}

initialiserProposer();
