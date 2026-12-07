/**
 * GreenMobility — js/reserver.js
 * Page Réserver un trajet (reserver.html?id=TRJ-xxx).
 *
 * - Sans identifiant valide : liste des trajets réservables (EF-RES-01).
 * - Détails du trajet (EF-RES-02), choix des places de 1 aux places restantes (EF-RES-03).
 * - Formulaire passager validé (§6.3, EF-RES-04), récapitulatif recalculé à chaque
 *   changement (EF-RES-05) avec économie et CO₂ évité.
 * - Trajet complet, passé, retiré ou proposé par l'utilisateur : formulaire désactivé
 *   avec explication (EF-RES-06, RG-01, RG-11) ; anti-doublon par e-mail (EF-RES-07, RG-03).
 * - Confirmation avec référence GM-RES-AAAAMMJJ-XXXX (EF-RES-08).
 * - Coordonnées préremplies avec le profil de l'utilisateur (EF-MES-12).
 */
"use strict";

const elReserver = {
  choix: document.getElementById("choix-trajet"),
  choixMessage: document.getElementById("choix-message"),
  choixListe: document.getElementById("choix-liste"),
  zone: document.getElementById("zone-reservation"),
  detail: document.getElementById("detail-trajet"),
  blocage: document.getElementById("alerte-blocage"),
  formulaire: document.getElementById("form-reservation"),
  resume: document.getElementById("resume-erreurs"),
  aidePlaces: document.getElementById("places-aide"),
  btnConfirmer: document.getElementById("btn-confirmer"),
  recap: {
    trajet: document.getElementById("recap-trajet"),
    date: document.getElementById("recap-date"),
    quantite: document.getElementById("recap-quantite"),
    prix: document.getElementById("recap-prix"),
    total: document.getElementById("recap-total"),
    economie: document.getElementById("recap-economie"),
    co2: document.getElementById("recap-co2"),
  },
  confirmation: document.getElementById("confirmation-reservation"),
  confirmationReference: document.getElementById("confirmation-reference"),
  confirmationDetails: document.getElementById("confirmation-details"),
  noteProfil: document.getElementById("note-profil"),
};

const champsReservation = {
  nom: document.getElementById("nom"),
  prenom: document.getElementById("prenom"),
  email: document.getElementById("email"),
  telephone: document.getElementById("telephone"),
  places: document.getElementById("places"),
};

/** Trajet réservé (relu juste avant l'enregistrement). */
let trajetChoisi = null;
let envoiEnCours = false;

/* --- Choix d'un trajet (sans identifiant valide) ------------------------------------- */

/**
 * Affiche la liste des trajets encore réservables.
 * @param {string} message - Explication affichée au-dessus de la liste.
 */
function afficherChoixTrajet(message) {
  const reservables = lireTrajets()
    .filter((t) => blocageReservation(t) === null)
    .sort((a, b) => dateHeureTrajet(a) - dateHeureTrajet(b));

  elReserver.choixMessage.textContent = message;
  elReserver.choixListe.replaceChildren(
    ...reservables.map((trajet) => creerElement("li", {}, [creerCarteTrajet(trajet, { mode: "choix" })]))
  );
  if (reservables.length === 0) {
    elReserver.choixListe.replaceChildren(creerElement("li", { classe: "graphique__vide", texte: "Aucun trajet n'est réservable pour le moment." }));
  }
  elReserver.choix.hidden = false;
  elReserver.zone.hidden = true;
}

/* --- Récapitulatif -------------------------------------------------------------------- */

/** @returns {number} Nombre de places saisi, NaN s'il est invalide. */
function placesSaisies() {
  const places = lireNombre(champsReservation.places.value);
  return Number.isInteger(places) && places >= 1 && places <= trajetChoisi.placesRestantes ? places : Number.NaN;
}

/** Recalcule le récapitulatif (EF-RES-05). */
function actualiserRecap() {
  const t = trajetChoisi;
  const places = placesSaisies();
  const distance = distanceEntre(t.depart, t.destination) || 0;
  const r = elReserver.recap;

  r.trajet.textContent = libelleTrajet(t);
  r.date.textContent = `${formaterDate(t.date, "court")} · ${t.heure}`;
  r.prix.textContent = formaterMontant(t.prix);
  if (Number.isNaN(places)) {
    r.quantite.textContent = "—";
    r.total.textContent = "—";
    r.economie.textContent = "—";
    r.co2.textContent = "—";
    return;
  }
  r.quantite.textContent = pluriel(places, "place");
  r.total.textContent = formaterMontant(t.prix * places);
  r.economie.textContent = formaterMontant(calculerEconomie(distance, t.prix, places));
  r.co2.textContent = formaterCO2(calculerCO2(distance, places));
}

/* --- Validation (§6.3) --------------------------------------------------------------- */

const validateurReservation = creerValidateur([
  {
    champ: champsReservation.nom,
    libelle: "Nom",
    verifier: () => (estNomValide(champsReservation.nom.value) ? "" : "Saisissez votre nom (2 à 50 lettres)."),
  },
  {
    champ: champsReservation.prenom,
    libelle: "Prénom",
    verifier: () => (estNomValide(champsReservation.prenom.value) ? "" : "Saisissez votre prénom (2 à 50 lettres)."),
  },
  {
    champ: champsReservation.email,
    libelle: "Adresse e-mail",
    verifier: () => {
      const email = champsReservation.email.value;
      if (!estEmailValide(email)) {
        return "Saisissez une adresse e-mail valide (ex. nom@domaine.tn).";
      }
      return trajetChoisi && aDejaReserve(trajetChoisi.id, email) ? messageRegle("doublon") : "";
    },
  },
  {
    champ: champsReservation.telephone,
    libelle: "Téléphone",
    verifier: () => (estTelephoneValide(champsReservation.telephone.value) ? "" : "Saisissez un numéro tunisien à 8 chiffres."),
  },
  {
    champ: champsReservation.places,
    libelle: "Nombre de places",
    verifier: () => {
      const places = lireNombre(champsReservation.places.value);
      if (!Number.isInteger(places) || places < 1) {
        return "Réservez au moins 1 place.";
      }
      const restantes = trajetChoisi.placesRestantes;
      return places > restantes ? `Il ne reste que ${pluriel(restantes, "place")} sur ce trajet.` : "";
    },
  },
]);

/**
 * Lien vers « Mes trajets » proposé quand l'adresse a déjà réservé ce trajet.
 * @returns {HTMLParagraphElement}
 */
function lienMesReservations() {
  return creerElement("p", {}, [
    "Retrouvez votre réservation dans ",
    creerElement("a", { texte: "Mes trajets et statistiques", attributs: { href: "mes-trajets.html#reservations" } }),
    ".",
  ]);
}

/* --- Préremplissage (EF-MES-12) ------------------------------------------------------- */

/**
 * Remplit les coordonnées avec le profil, sans écraser une valeur déjà présente
 * (saisie restaurée par le navigateur au retour sur la page).
 */
function preremplirPassager() {
  const profil = lireProfil();
  const valeurs = {
    nom: profil.nom,
    prenom: profil.prenom,
    email: profil.email,
    telephone: formaterTelephone(profil.telephone),
  };
  let prerempli = false;
  for (const [cle, valeur] of Object.entries(valeurs)) {
    if (champsReservation[cle].value === "") {
      champsReservation[cle].value = valeur;
      prerempli = true;
    }
  }
  elReserver.noteProfil.hidden = !prerempli;
}

/* --- Blocage et envoi ------------------------------------------------------------------ */

/**
 * Désactive le formulaire et explique pourquoi (EF-RES-06).
 * @param {string} code - Code renvoyé par blocageReservation().
 */
function bloquerFormulaire(code) {
  const liens = {
    auteur: creerElement("a", { texte: "Gérer mes trajets proposés", attributs: { href: "mes-trajets.html#offres" } }),
  };
  const lien = liens[code] || creerElement("a", { texte: "Voir les autres trajets disponibles", attributs: { href: "rechercher.html" } });
  elReserver.blocage.replaceChildren(
    creerElement("div", { classe: "alerte__contenu" }, [
      creerElement("p", { classe: "alerte__titre", texte: "Réservation impossible" }),
      creerElement("p", { texte: messageRegle(code) }),
      creerElement("p", {}, [lien]),
    ])
  );
  elReserver.blocage.hidden = false;
  elReserver.formulaire.querySelectorAll("fieldset").forEach((fieldset) => {
    fieldset.disabled = true;
  });
  elReserver.btnConfirmer.disabled = true;
  elReserver.aidePlaces.textContent = "";
}

/**
 * Affiche la confirmation (EF-RES-08).
 * @param {Object} reservation
 * @param {Object} trajet - Trajet après mise à jour des places.
 */
function afficherConfirmation(reservation, trajet) {
  const lignes = [
    ["Trajet", libelleTrajet(trajet)],
    ["Départ", `${formaterDate(trajet.date, "long")} à ${trajet.heure}`],
    ["Point de rencontre", trajet.pointRencontre],
    ["Conducteur", trajet.conducteur],
    ["Passager", `${reservation.prenom} ${reservation.nom}`],
    ["Places", pluriel(reservation.places, "place")],
    ["Total à régler au conducteur", formaterMontant(reservation.total)],
    ["Places encore libres", String(trajet.placesRestantes)],
  ];
  elReserver.confirmationReference.textContent = reservation.ref;
  elReserver.confirmationDetails.replaceChildren(
    ...lignes.map(([terme, valeur]) => creerElement("div", {}, [creerElement("dt", { texte: terme }), creerElement("dd", { texte: valeur })]))
  );
  elReserver.zone.hidden = true;
  elReserver.confirmation.hidden = false;
  document.querySelector(".entete-page").scrollIntoView({ block: "start" });
  elReserver.confirmation.focus({ preventScroll: true });
}

/** Vérifie puis enregistre la réservation. */
function envoyerReservation(evenement) {
  evenement.preventDefault();
  if (envoiEnCours) {
    return;
  }

  // Relit le trajet : un autre onglet a pu réserver les dernières places.
  trajetChoisi = lireTrajets().find((t) => t.id === trajetChoisi.id) || trajetChoisi;
  const blocage = blocageReservation(trajetChoisi);
  if (blocage) {
    bloquerFormulaire(blocage);
    elReserver.blocage.focus();
    return;
  }

  const erreurs = validateurReservation.validerTout();
  const doublon = erreurs.some((e) => e.champ === champsReservation.email && e.message === messageRegle("doublon"));
  afficherResumeErreurs(elReserver.resume, erreurs, doublon ? lienMesReservations() : null);
  if (erreurs.length > 0) {
    erreurs[0].champ.focus();
    return;
  }

  envoiEnCours = true;
  etatChargement(elReserver.btnConfirmer, true);
  const resultat = enregistrerReservation(
    trajetChoisi.id,
    {
      nom: champsReservation.nom.value.trim().replace(/\s+/g, " "),
      prenom: champsReservation.prenom.value.trim().replace(/\s+/g, " "),
      email: champsReservation.email.value.trim(),
      telephone: telephoneCourt(champsReservation.telephone.value),
    },
    lireNombre(champsReservation.places.value)
  );

  if (!resultat.ok) {
    envoiEnCours = false;
    etatChargement(elReserver.btnConfirmer, false);
    notifier(resultat.message, { type: "erreur", titre: "Réservation refusée" });
    if (resultat.code === "doublon") {
      afficherErreurChamp(champsReservation.email, resultat.message);
      afficherResumeErreurs(elReserver.resume, [{ champ: champsReservation.email, libelle: "Adresse e-mail", message: resultat.message }], lienMesReservations());
      champsReservation.email.focus();
    }
    return;
  }
  // Le bouton reste désactivé : la réservation est faite (EF-RES-07).
  afficherConfirmation(resultat.reservation, resultat.trajet);
}

/* --- Initialisation ---------------------------------------------------------------------- */

function initialiserReserver() {
  const id = lireParametreURL("id");
  const trajet = lireTrajets().find((t) => t.id === id);

  if (!id) {
    afficherChoixTrajet("Choisissez le trajet que vous souhaitez réserver.");
    return;
  }
  if (!trajet) {
    afficherChoixTrajet(`Le trajet « ${id} » est introuvable. Choisissez un trajet parmi ceux qui sont disponibles.`);
    return;
  }

  trajetChoisi = trajet;
  document.title = `Réserver ${libelleTrajet(trajet)} — GreenMobility`;
  elReserver.detail.replaceChildren(creerDetailsTrajet(trajet));
  elReserver.zone.hidden = false;

  const places = champsReservation.places;
  places.max = String(Math.max(1, trajet.placesRestantes));
  places.value = "1";
  elReserver.aidePlaces.textContent = `De 1 à ${trajet.placesRestantes} : ${pluriel(trajet.placesRestantes, "place restante", "places restantes")} sur ce trajet.`;
  actualiserStepper(places);
  actualiserRecap();

  const blocage = blocageReservation(trajet);
  if (blocage) {
    bloquerFormulaire(blocage);
    return;
  }

  preremplirPassager();
  places.addEventListener("input", actualiserRecap);
  elReserver.formulaire.addEventListener("submit", envoyerReservation);
}

initialiserReserver();
