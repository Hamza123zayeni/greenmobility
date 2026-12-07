/**
 * GreenMobility — js/storage.js
 * Accès à LocalStorage (clés gm_trajets, gm_reservations, gm_profil, gm_version). Aucun accès au DOM.
 *
 *  1. Lecture et écriture protégées (JSON.parse dans un try/catch)
 *  2. Fonctions de base : lireTrajets(), sauverTrajets(), lireReservations(),
 *     sauverReservations(), lireProfil(), initialiserDonnees(), reinitialiserDemo()
 *  3. Opérations métier groupées : chaque opération relit les données, vérifie
 *     les règles de gestion, puis enregistre trajets et réservations ensemble
 *     (si la seconde écriture échoue, la première est annulée).
 *
 * Les fonctions de calcul et de validation viennent de utils.js, chargé avant
 * les scripts de page : elles ne sont appelées qu'après le chargement complet.
 */
"use strict";

const CLES_STOCKAGE = Object.freeze({
  trajets: "gm_trajets",
  reservations: "gm_reservations",
  profil: "gm_profil",
  version: "gm_version",
});

/* ==========================================================================
   1. Lecture et écriture protégées
   ========================================================================== */

/** Copie en mémoire utilisée si LocalStorage est inaccessible (navigation très restreinte). */
const stockageMemoire = new Map();

/** @returns {boolean} true si LocalStorage accepte une écriture. */
function testerStockage() {
  try {
    const cle = "gm_test";
    window.localStorage.setItem(cle, "1");
    window.localStorage.removeItem(cle);
    return true;
  } catch (erreur) {
    return false;
  }
}

const stockageDisponible = testerStockage();

/**
 * @param {string} cle
 * @returns {string|null} Valeur brute, null si absente ou illisible.
 */
function lireBrut(cle) {
  if (!stockageDisponible) {
    return stockageMemoire.has(cle) ? stockageMemoire.get(cle) : null;
  }
  try {
    return window.localStorage.getItem(cle);
  } catch (erreur) {
    return null;
  }
}

/**
 * @param {string} cle
 * @param {string|null} valeur - null supprime la clé.
 * @returns {boolean} true si l'écriture a réussi.
 */
function ecrireBrut(cle, valeur) {
  if (!stockageDisponible) {
    if (valeur === null) {
      stockageMemoire.delete(cle);
    } else {
      stockageMemoire.set(cle, valeur);
    }
    return true;
  }
  try {
    if (valeur === null) {
      window.localStorage.removeItem(cle);
    } else {
      window.localStorage.setItem(cle, valeur);
    }
    return true;
  } catch (erreur) {
    // Quota dépassé ou stockage bloqué.
    return false;
  }
}

/**
 * Vérifie la forme minimale d'un trajet enregistré.
 * @param {*} t
 * @returns {boolean}
 */
function estTrajetLisible(t) {
  return Boolean(t) && typeof t === "object"
    && typeof t.id === "string" && typeof t.depart === "string" && typeof t.destination === "string"
    && typeof t.date === "string" && typeof t.heure === "string"
    && Number.isFinite(t.prix) && Number.isFinite(t.placesTotal) && Number.isFinite(t.placesRestantes)
    && (t.statut === "publie" || t.statut === "retire");
}

/**
 * Vérifie la forme minimale d'une réservation enregistrée.
 * @param {*} r
 * @returns {boolean}
 */
function estReservationLisible(r) {
  return Boolean(r) && typeof r === "object"
    && typeof r.ref === "string" && typeof r.trajetId === "string" && typeof r.email === "string"
    && Number.isFinite(r.places) && Number.isFinite(r.total)
    && (r.statut === "confirmee" || r.statut === "annulee");
}

/**
 * Lit un tableau JSON et vérifie chacun de ses éléments.
 * @param {string} cle
 * @param {(element: *) => boolean} estLisible
 * @returns {Object[]|null} null si la clé est absente, le JSON invalide ou un élément illisible.
 */
function lireTableau(cle, estLisible) {
  const brut = lireBrut(cle);
  if (brut === null) {
    return null;
  }
  try {
    const valeur = JSON.parse(brut);
    return Array.isArray(valeur) && valeur.every(estLisible) ? valeur : null;
  } catch (erreur) {
    return null;
  }
}

/**
 * @param {string} cle
 * @param {Object[]} tableau
 * @returns {boolean}
 */
function ecrireTableau(cle, tableau) {
  return ecrireBrut(cle, JSON.stringify(tableau));
}

/* ==========================================================================
   2. Fonctions de base
   ========================================================================== */

/** Écrit un jeu de démonstration neuf. @returns {boolean} */
function ecrireJeuDemo() {
  const { trajets, reservations } = creerJeuDemo();
  return ecrireTableau(CLES_STOCKAGE.trajets, trajets)
    && ecrireTableau(CLES_STOCKAGE.reservations, reservations)
    && ecrireBrut(CLES_STOCKAGE.version, VERSION_DONNEES);
}

/** Écouteurs prévenus quand des données illisibles sont remplacées pendant la navigation. */
const ecouteursRestauration = [];

/**
 * Inscrit une fonction appelée si des données illisibles sont remplacées par la démonstration.
 * @param {() => void} ecouteur
 */
function surRestaurationDonnees(ecouteur) {
  ecouteursRestauration.push(ecouteur);
}

/**
 * Lecture commune : des données illisibles sont remplacées par le jeu de démonstration (§5.4).
 * @param {string} cle
 * @param {(element: *) => boolean} estLisible
 * @returns {Object[]}
 */
function lireOuRestaurer(cle, estLisible) {
  const valeur = lireTableau(cle, estLisible);
  if (valeur !== null) {
    return valeur;
  }
  ecrireJeuDemo();
  ecouteursRestauration.forEach((ecouteur) => ecouteur());
  return lireTableau(cle, estLisible) || [];
}

/** @returns {Object[]} Tous les trajets (démonstration et publiés). */
function lireTrajets() {
  return lireOuRestaurer(CLES_STOCKAGE.trajets, estTrajetLisible);
}

/** @returns {Object[]} Toutes les réservations. */
function lireReservations() {
  return lireOuRestaurer(CLES_STOCKAGE.reservations, estReservationLisible);
}

/**
 * @param {Object[]} trajets
 * @returns {boolean} true si l'enregistrement a réussi.
 */
function sauverTrajets(trajets) {
  return ecrireTableau(CLES_STOCKAGE.trajets, trajets);
}

/**
 * @param {Object[]} reservations
 * @returns {boolean} true si l'enregistrement a réussi.
 */
function sauverReservations(reservations) {
  return ecrireTableau(CLES_STOCKAGE.reservations, reservations);
}

/**
 * Enregistre trajets et réservations ensemble : si la seconde écriture échoue,
 * les trajets reprennent leur valeur précédente.
 * @param {Object[]} trajets
 * @param {Object[]} reservations
 * @returns {boolean}
 */
function sauverEnsemble(trajets, reservations) {
  const trajetsAvant = lireBrut(CLES_STOCKAGE.trajets);
  if (!sauverTrajets(trajets)) {
    return false;
  }
  if (!sauverReservations(reservations)) {
    ecrireBrut(CLES_STOCKAGE.trajets, trajetsAvant);
    return false;
  }
  return true;
}

/**
 * Profil de l'utilisateur (EF-MES-12). Pas de mot de passe : ce n'est pas un compte,
 * seulement des coordonnées et un rôle enregistrés dans ce navigateur.
 * @typedef {Object} Profil
 * @property {string} prenom
 * @property {string} nom
 * @property {string} email
 * @property {string} telephone - 8 chiffres, sans indicatif.
 * @property {"passager"|"conducteur"|"les-deux"} role
 * @property {string} [photo] - Photo carrée en data URL JPEG, préparée par preparerPhotoProfil().
 */

/** @returns {Profil} Profil de l'utilisateur simulé, utilisé tant qu'aucun profil n'est enregistré. */
function profilParDefaut() {
  return {
    prenom: UTILISATEUR.prenom,
    nom: UTILISATEUR.nomFamille,
    email: UTILISATEUR.email,
    telephone: UTILISATEUR.telephone,
    role: ROLE_PAR_DEFAUT,
  };
}

/**
 * @param {*} p
 * @returns {boolean} true si p a la forme d'un profil enregistré.
 */
function estProfilLisible(p) {
  return Boolean(p) && typeof p === "object"
    && ["prenom", "nom", "email", "telephone"].every((champ) => typeof p[champ] === "string")
    && Object.prototype.hasOwnProperty.call(ROLES, p.role)
    && (p.photo === undefined || estPhotoLisible(p.photo));
}

/**
 * Seule une image en data URL est acceptée comme photo (jamais une adresse externe).
 * @param {*} photo
 * @returns {boolean}
 */
function estPhotoLisible(photo) {
  return typeof photo === "string" && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(photo);
}

/**
 * Profil enregistré, ou profil par défaut s'il est absent ou illisible.
 * @returns {Profil}
 */
function lireProfil() {
  try {
    const profil = JSON.parse(lireBrut(CLES_STOCKAGE.profil));
    return estProfilLisible(profil) ? profil : profilParDefaut();
  } catch (erreur) {
    return profilParDefaut();
  }
}

/**
 * À appeler au chargement de chaque page : écrit le jeu de démonstration si la
 * version est absente ou différente, ou si les données sont illisibles.
 * @returns {{etat: "ok"|"premier-chargement"|"nouvelle-version"|"restaure"|"memoire"}}
 */
function initialiserDonnees() {
  const version = lireBrut(CLES_STOCKAGE.version);
  if (version !== VERSION_DONNEES) {
    ecrireJeuDemo();
    if (!stockageDisponible) {
      return { etat: "memoire" };
    }
    return { etat: version === null ? "premier-chargement" : "nouvelle-version" };
  }
  const lisibles = lireTableau(CLES_STOCKAGE.trajets, estTrajetLisible) !== null
    && lireTableau(CLES_STOCKAGE.reservations, estReservationLisible) !== null;
  if (!lisibles) {
    ecrireJeuDemo();
    return { etat: "restaure" };
  }
  return { etat: "ok" };
}

/**
 * Remet le jeu de démonstration initial et le profil par défaut (après confirmation, RG-10).
 * @returns {boolean} true si l'écriture a réussi.
 */
function reinitialiserDemo() {
  return ecrireJeuDemo() && ecrireBrut(CLES_STOCKAGE.profil, null);
}

/* ==========================================================================
   3. Opérations métier groupées
   ========================================================================== */

/**
 * @typedef {Object} Resultat
 * @property {boolean} ok
 * @property {string} [code] - Code de la règle non respectée (voir MESSAGES_REGLES).
 * @property {string} [message] - Message prêt à afficher.
 */

/**
 * @param {string} code
 * @param {string} [message]
 * @returns {Resultat}
 */
function echec(code, message = messageRegle(code)) {
  return { ok: false, code, message };
}

/**
 * Champs d'un trajet saisis dans le formulaire Proposer.
 * @typedef {Object} SaisieTrajet
 * @property {string} conducteur
 * @property {string} email
 * @property {string} depart
 * @property {string} destination
 * @property {string} date - AAAA-MM-JJ
 * @property {string} heure - HH:MM
 * @property {string} pointRencontre
 * @property {number} placesTotal
 * @property {number} prix
 * @property {string} precisions
 */

/** @param {Object[]} trajets @returns {string} Identifiant suivant : TRJ-020… */
function prochainIdTrajet(trajets) {
  const max = trajets.reduce((m, t) => Math.max(m, Number.parseInt(t.id.replace(/\D/g, ""), 10) || 0), 0);
  return `TRJ-${String(max + 1).padStart(3, "0")}`;
}

/**
 * Publie un nouveau trajet de l'utilisateur simulé (EF-PRO-04, EF-PRO-05).
 * @param {SaisieTrajet} saisie
 * @returns {Resultat & {trajet?: Object}}
 */
function publierTrajet(saisie) {
  const trajets = lireTrajets();
  const trajet = {
    id: prochainIdTrajet(trajets),
    ref: genererReference("OFF", new Set(trajets.map((t) => t.ref))),
    depart: saisie.depart,
    destination: saisie.destination,
    date: saisie.date,
    heure: saisie.heure,
    prix: saisie.prix,
    conducteur: saisie.conducteur,
    email: saisie.email,
    placesTotal: saisie.placesTotal,
    placesRestantes: saisie.placesTotal,
    pointRencontre: saisie.pointRencontre,
    conditions: [],
    precisions: saisie.precisions,
    auteur: "moi",
    statut: "publie",
    creeLe: horodatage(),
  };
  trajets.push(trajet);
  return sauverTrajets(trajets) ? { ok: true, trajet } : echec("stockage");
}

/**
 * Indique si un trajet peut être modifié ou retiré (RG-06) et pourquoi.
 * @param {Object|undefined} trajet
 * @returns {null|string} null si c'est possible, sinon un code de règle.
 */
function blocageModification(trajet) {
  if (!trajet) {
    return "introuvable";
  }
  if (trajet.auteur !== "moi") {
    return "non-modifiable";
  }
  if (trajet.statut === "retire") {
    return "deja-retire";
  }
  return estTrajetPasse(trajet) ? "termine" : null;
}

/**
 * Modifie un trajet de l'utilisateur simulé (EF-PRO-06, RG-06, RG-08).
 * Les réservations existantes gardent le prix payé au moment de la réservation.
 * @param {string} id
 * @param {SaisieTrajet} saisie
 * @returns {Resultat & {trajet?: Object}}
 */
function modifierTrajet(id, saisie) {
  const trajets = lireTrajets();
  const trajet = trajets.find((t) => t.id === id);
  const blocage = blocageModification(trajet);
  if (blocage) {
    return echec(blocage);
  }
  const reservees = trajet.placesTotal - trajet.placesRestantes;
  if (saisie.placesTotal < reservees) {
    return echec("places-reservees", `${pluriel(reservees, "place est déjà réservée", "places sont déjà réservées")} : proposez-en au moins ${reservees}.`);
  }
  Object.assign(trajet, {
    depart: saisie.depart,
    destination: saisie.destination,
    date: saisie.date,
    heure: saisie.heure,
    prix: saisie.prix,
    conducteur: saisie.conducteur,
    email: saisie.email,
    placesTotal: saisie.placesTotal,
    placesRestantes: saisie.placesTotal - reservees,
    pointRencontre: saisie.pointRencontre,
    precisions: saisie.precisions,
    modifieLe: horodatage(),
  });
  return sauverTrajets(trajets) ? { ok: true, trajet } : echec("stockage");
}

/**
 * Retire un trajet de l'utilisateur simulé et annule ses réservations confirmées
 * (EF-PRO-07, RG-06, RG-07).
 * @param {string} id
 * @returns {Resultat & {trajet?: Object, annulees?: number}}
 */
function retirerTrajet(id) {
  const trajets = lireTrajets();
  const reservations = lireReservations();
  const trajet = trajets.find((t) => t.id === id);
  const blocage = blocageModification(trajet);
  if (blocage) {
    return echec(blocage);
  }
  const maintenant = horodatage();
  let annulees = 0;
  for (const reservation of reservations) {
    if (reservation.trajetId === id && reservation.statut === "confirmee") {
      reservation.statut = "annulee";
      reservation.annuleeLe = maintenant;
      reservation.motifAnnulation = "trajet-retire";
      annulees += 1;
    }
  }
  trajet.statut = "retire";
  trajet.retireLe = maintenant;
  trajet.placesRestantes = trajet.placesTotal;
  return sauverEnsemble(trajets, reservations) ? { ok: true, trajet, annulees } : echec("stockage");
}

/**
 * Coordonnées saisies dans le formulaire Réserver.
 * @typedef {Object} SaisiePassager
 * @property {string} nom
 * @property {string} prenom
 * @property {string} email
 * @property {string} telephone
 */

/**
 * Indique si l'adresse a déjà une réservation confirmée sur ce trajet (RG-03).
 * @param {string} trajetId
 * @param {string} email
 * @param {Object[]} [reservations]
 * @returns {boolean}
 */
function aDejaReserve(trajetId, email, reservations = lireReservations()) {
  const adresse = email.trim().toLowerCase();
  return reservations.some((r) => r.trajetId === trajetId && r.statut === "confirmee" && r.email.toLowerCase() === adresse);
}

/**
 * Enregistre une réservation et retire les places du trajet dans la même opération
 * (EF-RES-08, RG-01 à RG-04, RG-09, RG-11).
 * @param {string} trajetId
 * @param {SaisiePassager} passager
 * @param {number} places
 * @returns {Resultat & {reservation?: Object, trajet?: Object}}
 */
function enregistrerReservation(trajetId, passager, places) {
  const trajets = lireTrajets();
  const reservations = lireReservations();
  const trajet = trajets.find((t) => t.id === trajetId);

  const blocage = blocageReservation(trajet);
  if (blocage) {
    return echec(blocage);
  }
  if (!Number.isInteger(places) || places < 1 || places > trajet.placesRestantes) {
    return echec("places", `Il ne reste que ${pluriel(trajet.placesRestantes, "place")} sur ce trajet.`);
  }
  if (aDejaReserve(trajetId, passager.email, reservations)) {
    return echec("doublon");
  }

  const reservation = {
    ref: genererReference("RES", new Set(reservations.map((r) => r.ref))),
    trajetId,
    nom: passager.nom,
    prenom: passager.prenom,
    email: passager.email,
    telephone: passager.telephone,
    places,
    prixUnitaire: trajet.prix,
    total: trajet.prix * places,
    statut: "confirmee",
    parMoi: true,
    creeLe: horodatage(),
  };
  reservations.push(reservation);
  trajet.placesRestantes -= places;
  return sauverEnsemble(trajets, reservations) ? { ok: true, reservation, trajet } : echec("stockage");
}

/**
 * Annule une réservation à venir et rend ses places au trajet (EF-MES-04, RG-04, RG-05).
 * @param {string} ref
 * @returns {Resultat & {reservation?: Object, trajet?: Object}}
 */
function annulerReservation(ref) {
  const trajets = lireTrajets();
  const reservations = lireReservations();
  const reservation = reservations.find((r) => r.ref === ref);
  if (!reservation) {
    return echec("introuvable", "Cette réservation est introuvable.");
  }
  const trajet = trajets.find((t) => t.id === reservation.trajetId);
  if (statutReservation(reservation, trajet) !== "a-venir") {
    return echec("non-annulable");
  }
  reservation.statut = "annulee";
  reservation.annuleeLe = horodatage();
  trajet.placesRestantes = Math.min(trajet.placesTotal, trajet.placesRestantes + reservation.places);
  return sauverEnsemble(trajets, reservations) ? { ok: true, reservation, trajet } : echec("stockage");
}

/**
 * Enregistre le profil (EF-MES-12). Les offres de l'utilisateur encore à venir
 * prennent son nouveau nom et sa nouvelle adresse, dans la même opération ;
 * les trajets passés et retirés gardent leur historique.
 * @param {Profil} saisie - Valeurs déjà validées (§6.3).
 * @returns {Resultat & {profil?: Profil, offresMisesAJour?: number}}
 */
function enregistrerProfil(saisie) {
  const profil = {
    prenom: saisie.prenom,
    nom: saisie.nom,
    email: saisie.email,
    telephone: saisie.telephone,
    role: saisie.role,
    modifieLe: horodatage(),
  };
  // La photo se gère à part (enregistrerPhotoProfil) : elle est conservée ici.
  const photo = lireProfil().photo;
  if (photo) {
    profil.photo = photo;
  }
  const conducteur = nomComplet(profil);
  const trajets = lireTrajets();
  const aMettreAJour = trajets.filter((t) => t.auteur === "moi" && t.statut === "publie" && !estTrajetPasse(t)
    && (t.conducteur !== conducteur || t.email !== profil.email));
  aMettreAJour.forEach((t) => Object.assign(t, { conducteur, email: profil.email }));

  const profilAvant = lireBrut(CLES_STOCKAGE.profil);
  if (!ecrireBrut(CLES_STOCKAGE.profil, JSON.stringify(profil))) {
    return echec("stockage");
  }
  if (aMettreAJour.length > 0 && !sauverTrajets(trajets)) {
    ecrireBrut(CLES_STOCKAGE.profil, profilAvant);
    return echec("stockage");
  }
  return { ok: true, profil, offresMisesAJour: aMettreAJour.length };
}

/**
 * Ajoute, remplace ou retire la photo du profil (EF-MES-12), enregistrée aussitôt.
 * Les coordonnées et le rôle enregistrés ne changent pas.
 * @param {string|null} photo - Data URL préparée par preparerPhotoProfil(), ou null pour la retirer.
 * @returns {Resultat & {profil?: Profil}}
 */
function enregistrerPhotoProfil(photo) {
  if (photo !== null && !estPhotoLisible(photo)) {
    return echec("photo", "Cette photo n'a pas pu être lue. Choisissez une autre image.");
  }
  const profil = { ...lireProfil(), modifieLe: horodatage() };
  if (photo) {
    profil.photo = photo;
  } else {
    delete profil.photo;
  }
  return ecrireBrut(CLES_STOCKAGE.profil, JSON.stringify(profil)) ? { ok: true, profil } : echec("stockage");
}
