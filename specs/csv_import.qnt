// -*- mode: Bluespec; -*-
//
// Import d'un CSV en batchs entre deux serveurs.
//
//   S1 (a le CSV) --Batch(i, lignes)--> S2 (la DB)
//   S1 <-------------Ack(i)------------ S2
//
// Protocole (stop-and-wait) :
//   - S1 envoie le batch courant et le renvoie tant qu'il n'a pas reçu l'ack
//     (timeout implicite, retries illimités).
//   - S2 insère le batch dans UNE transaction (tout ou rien), puis envoie Ack(i).
//   - Chaque ligne a un id unique : S2 ignore les ids déjà présents
//     (INSERT ... ON CONFLICT (id) DO NOTHING). C'est ce qui rend les renvois sûrs.
//   - S1 persiste sur disque le nombre de batchs confirmés. Après un crash il
//     reprend à partir de là.
//
// Pannes modélisées :
//   - réseau : perte, duplication, réordonnancement (le réseau est un ensemble),
//     partition (tous les messages en vol sont perdus, rien ne passe tant
//     qu'elle dure) ;
//   - machines : crash puis redémarrage de S1 et de S2.
//
// Pour pouvoir vérifier la vivacité, le nombre de pannes est borné par
// MAX_FAULTS : c'est notre façon de dire « les pannes finissent par cesser ».
// Les redémarrages et la fin d'une partition ne comptent pas comme des pannes.

module csv_import {
  // ---------------------------------------------------------------- paramètres
  const N: int            // nombre de lignes dans le CSV
  const BATCH_SIZE: int   // n, taille d'un batch
  const MAX_FAULTS: int   // nombre max de pannes dans une exécution
  const DEDUP: bool       // S2 ignore-t-il les ids déjà insérés ? (false = version boguée)

  // Le CSV : des ids de lignes, dans l'ordre du fichier.
  pure val CSV: List[int] = range(0, N)
  pure val NUM_BATCHES: int = (N + BATCH_SIZE - 1) / BATCH_SIZE

  pure def min(a: int, b: int): int = if (a < b) a else b

  // Lignes du batch i (le dernier peut être plus petit).
  pure def rowsOf(i: int): List[int] =
    CSV.slice(i * BATCH_SIZE, min((i + 1) * BATCH_SIZE, N))

  pure def listToSet(l: List[int]): Set[int] =
    l.foldl(Set(), (s, x) => s.union(Set(x)))

  // ---------------------------------------------------------------- messages
  type Msg =
    | Batch({ idx: int, rows: List[int] })
    | Ack(int)

  pure def isAck(m: Msg): bool = match m { | Ack(_) => true | Batch(_) => false }
  pure def ackIdx(m: Msg): int = match m { | Ack(i) => i | Batch(_) => -1 }
  pure def isBatch(m: Msg): bool = not(isAck(m))
  pure def batchOf(m: Msg): { idx: int, rows: List[int] } =
    match m { | Batch(b) => b | Ack(_) => { idx: -1, rows: List() } }

  // ---------------------------------------------------------------- état
  // S1
  var s1Alive: bool
  var s1Acked: int            // DURABLE : nb de batchs confirmés = prochain batch à envoyer

  // S2
  var s2Alive: bool
  var dbRows: List[int]       // DURABLE : la table, dans l'ordre d'insertion
  var s2PendingAcks: Set[int] // VOLATILE : batchs committés dont l'ack n'est pas encore parti

  // Réseau
  var network: Set[Msg]       // messages en vol (un ensemble : aucun ordre garanti)
  var partitioned: bool

  // Compteur de pannes
  var faults: int

  // ---------------------------------------------------------------- helpers
  val importDone: bool = s1Acked == NUM_BATCHES
  val canFault: bool = faults < MAX_FAULTS

  // Envoyer un message : perdu d'office si le réseau est partitionné.
  def send(m: Msg): Set[Msg] =
    if (partitioned) network else network.union(Set(m))

  // ---------------------------------------------------------------- init
  action init = all {
    s1Alive' = true,
    s1Acked' = 0,
    s2Alive' = true,
    dbRows' = List(),
    s2PendingAcks' = Set(),
    network' = Set(),
    partitioned' = false,
    faults' = 0,
  }

  // ---------------------------------------------------------------- S1
  // Premier envoi ET renvoi après timeout : même action.
  action s1SendBatch = all {
    s1Alive,
    not(importDone),
    network' = send(Batch({ idx: s1Acked, rows: rowsOf(s1Acked) })),
    s1Alive' = s1Alive, s1Acked' = s1Acked,
    s2Alive' = s2Alive, dbRows' = dbRows, s2PendingAcks' = s2PendingAcks,
    partitioned' = partitioned, faults' = faults,
  }

  // Réception d'un ack. `duplicate` = le réseau garde une copie du message
  // (il pourra être relivré plus tard) ; ça compte comme une panne.
  action s1ReceiveAck(m: Msg, duplicate: bool): bool = all {
    s1Alive,
    not(partitioned),
    network.contains(m),
    duplicate implies canFault,
    isAck(m),
    // On n'avance que si c'est l'ack du batch courant ; un vieil ack est ignoré.
    // On suppose « recevoir + écrire sur disque » atomique : si S1 meurt
    // entre les deux, il renverra juste le batch, ce que le modèle couvre déjà.
    s1Acked' = if (ackIdx(m) == s1Acked) s1Acked + 1 else s1Acked,
    network' = if (duplicate) network else network.exclude(Set(m)),
    faults' = if (duplicate) faults + 1 else faults,
    s1Alive' = s1Alive,
    s2Alive' = s2Alive, dbRows' = dbRows, s2PendingAcks' = s2PendingAcks,
    partitioned' = partitioned,
  }

  // ---------------------------------------------------------------- S2
  // Réception d'un batch + transaction. La transaction est atomique : si S2
  // meurt « pendant », c'est comme si cette action n'avait jamais eu lieu.
  action s2ReceiveBatch(m: Msg, duplicate: bool): bool = all {
    s2Alive,
    not(partitioned),
    network.contains(m),
    duplicate implies canFault,
    isBatch(m),
    val b = batchOf(m)
    val existing = listToSet(dbRows)
    val toInsert = if (DEDUP) b.rows.select(r => not(existing.contains(r))) else b.rows
    all {
      dbRows' = dbRows.concat(toInsert),
      s2PendingAcks' = s2PendingAcks.union(Set(b.idx)),
    },
    network' = if (duplicate) network else network.exclude(Set(m)),
    faults' = if (duplicate) faults + 1 else faults,
    s1Alive' = s1Alive, s1Acked' = s1Acked,
    s2Alive' = s2Alive,
    partitioned' = partitioned,
  }

  // Envoi de l'ack, APRÈS le commit : S2 peut mourir entre les deux.
  action s2SendAck(i: int): bool = all {
    s2Alive,
    s2PendingAcks.contains(i),
    s2PendingAcks' = s2PendingAcks.exclude(Set(i)),
    network' = send(Ack(i)),
    s1Alive' = s1Alive, s1Acked' = s1Acked,
    s2Alive' = s2Alive, dbRows' = dbRows,
    partitioned' = partitioned, faults' = faults,
  }

  // ---------------------------------------------------------------- pannes
  action loseMessage(m: Msg): bool = all {
    canFault,
    network.contains(m),
    network' = network.exclude(Set(m)),
    faults' = faults + 1,
    s1Alive' = s1Alive, s1Acked' = s1Acked,
    s2Alive' = s2Alive, dbRows' = dbRows, s2PendingAcks' = s2PendingAcks,
    partitioned' = partitioned,
  }

  action crashS1 = all {
    canFault,
    s1Alive,
    s1Alive' = false,           // s1Acked est sur disque : conservé
    faults' = faults + 1,
    s1Acked' = s1Acked,
    s2Alive' = s2Alive, dbRows' = dbRows, s2PendingAcks' = s2PendingAcks,
    network' = network, partitioned' = partitioned,
  }

  action crashS2 = all {
    canFault,
    s2Alive,
    s2Alive' = false,
    s2PendingAcks' = Set(),     // volatile : perdu. dbRows est durable : conservé
    faults' = faults + 1,
    s1Alive' = s1Alive, s1Acked' = s1Acked,
    dbRows' = dbRows,
    network' = network, partitioned' = partitioned,
  }

  action startPartition = all {
    canFault,
    not(partitioned),
    partitioned' = true,
    network' = Set(),           // tout ce qui était en vol est perdu
    faults' = faults + 1,
    s1Alive' = s1Alive, s1Acked' = s1Acked,
    s2Alive' = s2Alive, dbRows' = dbRows, s2PendingAcks' = s2PendingAcks,
  }

  // ---------------------------------------------------------------- récupération
  action recoverS1 = all {
    not(s1Alive),
    s1Alive' = true,
    s1Acked' = s1Acked,
    s2Alive' = s2Alive, dbRows' = dbRows, s2PendingAcks' = s2PendingAcks,
    network' = network, partitioned' = partitioned, faults' = faults,
  }

  action recoverS2 = all {
    not(s2Alive),
    s2Alive' = true,
    s1Alive' = s1Alive, s1Acked' = s1Acked,
    dbRows' = dbRows, s2PendingAcks' = s2PendingAcks,
    network' = network, partitioned' = partitioned, faults' = faults,
  }

  action healPartition = all {
    partitioned,
    partitioned' = false,
    s1Alive' = s1Alive, s1Acked' = s1Acked,
    s2Alive' = s2Alive, dbRows' = dbRows, s2PendingAcks' = s2PendingAcks,
    network' = network, faults' = faults,
  }

  // Une fois l'import fini, le système peut rester immobile (évite un deadlock).
  action idle = all {
    importDone,
    s1Alive' = s1Alive, s1Acked' = s1Acked,
    s2Alive' = s2Alive, dbRows' = dbRows, s2PendingAcks' = s2PendingAcks,
    network' = network, partitioned' = partitioned, faults' = faults,
  }

  // ---------------------------------------------------------------- step
  // Versions « n'importe quel message » des actions paramétrées.
  action s1ReceiveAnyAck = {
    nondet m = network.oneOf()
    nondet duplicate = Bool.oneOf()
    s1ReceiveAck(m, duplicate)
  }

  action s2ReceiveAnyBatch = {
    nondet m = network.oneOf()
    nondet duplicate = Bool.oneOf()
    s2ReceiveBatch(m, duplicate)
  }

  action s2SendAnyAck = {
    nondet i = s2PendingAcks.oneOf()
    s2SendAck(i)
  }

  action loseAnyMessage = {
    nondet m = network.oneOf()
    loseMessage(m)
  }

  action step = any {
    s1SendBatch,
    s1ReceiveAnyAck,
    s2ReceiveAnyBatch,
    s2SendAnyAck,
    loseAnyMessage,
    crashS1,
    crashS2,
    startPartition,
    recoverS1,
    recoverS2,
    healPartition,
    idle,
  }

  // ---------------------------------------------------------------- sûreté
  val dbSet: Set[int] = listToSet(dbRows)

  // Aucune ligne n'est présente deux fois dans la DB.
  val noDuplicates: bool = dbRows.length() == dbSet.size()

  // Tout batch confirmé à S1 est réellement dans la DB (rien de perdu).
  val noLoss: bool =
    0.to(s1Acked - 1).forall(i => listToSet(rowsOf(i)).subseteq(dbSet))

  // La DB contient toujours un préfixe du CSV : les lignes arrivent dans l'ordre du fichier.
  val orderPreserved: bool =
    dbRows.indices().forall(i => i < N and dbRows[i] == CSV[i])

  // Quand l'import est fini, la DB contient exactement le CSV.
  val doneMeansExactCopy: bool = importDone implies dbRows == CSV

  val safety: bool = noDuplicates and noLoss and orderPreserved and doneMeansExactCopy

  // ---------------------------------------------------------------- vivacité
  val vars = (s1Alive, s1Acked, s2Alive, dbRows, s2PendingAcks, network, partitioned, faults)

  // Équité faible : une action qui reste possible finit par se produire.
  // On ne met PAS d'équité sur les pannes (elles peuvent ne jamais arriver).
  temporal fairness =
    weakFair(s1SendBatch, vars) and
    weakFair(s1ReceiveAnyAck, vars) and
    weakFair(s2ReceiveAnyBatch, vars) and
    weakFair(s2SendAnyAck, vars) and
    weakFair(recoverS1, vars) and
    weakFair(recoverS2, vars) and
    weakFair(healPartition, vars)

  // Sous équité (et avec un nombre de pannes borné), l'import se termine toujours.
  temporal eventuallyDone = fairness implies eventually(importDone)

  // Contre-exemple attendu : sans équité, S2 peut mourir et ne jamais renaître.
  temporal eventuallyDoneNoFairness = eventually(importDone)

  // ---------------------------------------------------------------- tests (scénarios)
  // S2 committe le batch 0, meurt avant d'envoyer l'ack, renaît ;
  // S1 renvoie le batch 0 et la DB ne contient pas de doublon.
  run crashAfterCommitTest = {
    val b0 = Batch({ idx: 0, rows: rowsOf(0) })
    init
      .then(s1SendBatch)
      .then(s2ReceiveBatch(b0, false))
      .then(crashS2)
      .then(recoverS2)
      .then(s1SendBatch)                 // timeout -> renvoi
      .then(s2ReceiveBatch(b0, false))   // la transaction ignore les ids déjà là
      .then(s2SendAck(0))
      .then(s1ReceiveAck(Ack(0), false))
      .then(all {
        assert(s1Acked == 1),
        assert(dbRows == rowsOf(0)),
        assert(safety),
        nothingChanges,
      })
  }

  // Petit utilitaire pour terminer un `then` par une action qui ne change rien.
  action nothingChanges = all {
    s1Alive' = s1Alive, s1Acked' = s1Acked,
    s2Alive' = s2Alive, dbRows' = dbRows, s2PendingAcks' = s2PendingAcks,
    network' = network, partitioned' = partitioned, faults' = faults,
  }

  // Un vieil ack dupliqué qui arrive en retard ne fait pas avancer S1 deux fois.
  run staleAckTest = {
    val b0 = Batch({ idx: 0, rows: rowsOf(0) })
    init
      .then(s1SendBatch)
      .then(s2ReceiveBatch(b0, false))
      .then(s2SendAck(0))
      .then(s1ReceiveAck(Ack(0), true))  // le réseau garde une copie de Ack(0)
      .then(s1ReceiveAck(Ack(0), false)) // la copie arrive : ignorée
      .then(all { assert(s1Acked == 1), nothingChanges })
  }
}

// Instance vérifiée : 5 lignes, batchs de 2 (=> 3 batchs, le dernier d'une ligne).
module csv_import_ok {
  import csv_import(N = 5, BATCH_SIZE = 2, MAX_FAULTS = 3, DEDUP = true).*
}

// Variante boguée pour apprendre : S2 n'ignore pas les ids déjà insérés.
module csv_import_nodedup {
  import csv_import(N = 3, BATCH_SIZE = 2, MAX_FAULTS = 2, DEDUP = false).*
}
