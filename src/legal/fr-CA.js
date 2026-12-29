// Politique de confidentialité et conditions, en français (Québec). Même structure que en.js.
export default {
  privacy: {
    lead: 'ShiftSync aide les petits commerces à planifier les quarts de leur équipe. Cette page explique ce qui est conservé à votre sujet, qui le voit, et comment en obtenir une copie ou le faire supprimer.',
    sections: [
      { title: 'Qui est responsable', blocks: [
        '{operator}, {address}, exploite ShiftSync et est la personne responsable de la protection des renseignements personnels. Écrivez à {email} pour toute question ou demande au sujet de vos données.',
        'Le commerce pour lequel vous travaillez décide de ce qu’il note sur son équipe, et pourquoi. Il est responsable de vos quarts, heures, salaire, compétences, disponibilités et congés, que ShiftSync traite pour son compte. ShiftSync est responsable de votre compte\u00a0: votre nom, votre nom d’utilisateur, votre adresse courriel et votre mot de passe.',
      ] },
      { title: 'Ce qui est conservé', blocks: [
        { head: ['Quoi', 'Détails', 'Qui l’entre', 'Pourquoi'], rows: [
          ['Votre compte', 'Nom, nom d’utilisateur, adresse courriel, langue, votre mot de passe sous une forme chiffrée que personne ne peut lire, et le code d’invitation utilisé à l’inscription, jusqu’à ce qu’il serve', 'Vous', 'Pour ouvrir une session et pour que votre équipe sache qui vous êtes'],
          ['Renseignements de travail', 'Le commerce dont vous faites partie, si vous êtes gestionnaire, les heures souhaitées, la limite d’heures, le type de contrat, les compétences, le salaire horaire, et s’il vaut mieux que vous travailliez avec une personne d’expérience', 'Votre gestionnaire', 'Pour planifier les quarts et estimer les salaires'],
          ['Règles de planification', 'Par exemple, deux personnes à ne pas mettre à l’horaire ensemble', 'Votre gestionnaire', 'Pour planifier les quarts'],
          ['Disponibilités et congés', 'Quand vous pouvez travailler, les dates demandées, et une raison si vous choisissez d’en donner une', 'Vous', 'Pour ne pas vous mettre à l’horaire quand vous ne pouvez pas travailler'],
          ['Quarts', 'Dates, heures et pauses', 'Votre gestionnaire, avec le planificateur automatique', 'Pour faire fonctionner le commerce et vous dire quand vous travaillez'],
          ['Données techniques', 'Adresse Internet, type de navigateur et heure de chaque requête', 'Enregistrées automatiquement', 'Pour que le service fonctionne et reste sûr'],
        ] },
        'ShiftSync ne demande ni numéro d’identité, ni coordonnées bancaires, ni renseignements de santé, ni votre position. N’écrivez pas de détails de santé comme raison d’un congé\u00a0: «\u00a0rendez-vous\u00a0» suffit.',
        'Il n’y a ni publicité, ni témoins publicitaires, ni outils de suivi. L’application garde quelques éléments dans votre propre navigateur pour fonctionner, comme votre session, votre langue et le dernier commerce ouvert.',
      ] },
      { title: 'Qui peut les voir', blocks: [
        [
          'Vos gestionnaires voient vos renseignements de travail, vos disponibilités, vos congés avec leur raison, et vos quarts. Ils ne voient ni votre adresse courriel ni votre mot de passe.',
          'Vos collègues du même commerce voient votre nom, vos compétences et si vous êtes gestionnaire. Ils voient aussi vos quarts publiés, sauf si le commerce a désactivé cette option. Ils ne voient pas votre salaire, vos heures, vos disponibilités, vos congés ni les règles qui vous concernent.',
          'Les entreprises du tableau ci-dessous, qui font fonctionner des parties du service pour ShiftSync.',
          'La personne qui exploite ShiftSync, seulement pour régler un problème, répondre à votre demande, ou lorsque la loi l’exige.',
        ],
        { head: ['Entreprise', 'Son rôle', 'Ce qu’elle traite', 'Où'], rows: [
          ['Supabase', 'Base de données et ouverture de session', 'Tout ce qui figure dans le tableau précédent', 'Londres, Royaume-Uni'],
          ['Vercel', 'Livre le site Web à votre navigateur', 'Données techniques seulement', 'États-Unis et autres pays'],
          ['Resend', 'Envoie les courriels', 'Votre adresse courriel, votre nom et les quarts ou la réponse contenus dans le courriel', 'États-Unis'],
        ] },
        'Vos données ne sont jamais vendues ni utilisées pour de la publicité.',
      ] },
      { title: 'Où elles sont conservées', blocks: [
        'La base de données est à Londres. La Commission européenne a décidé que le Royaume-Uni protège suffisamment les données personnelles pour qu’elles y soient envoyées depuis l’Union européenne, jusqu’au 27\u00a0décembre 2031. Vercel et Resend travaillent aux États-Unis selon les clauses contractuelles types de la Commission européenne.',
        'Si vous êtes au Québec, vos renseignements sont donc traités à l’extérieur du Québec.',
      ] },
      { title: 'Combien de temps elles sont gardées', blocks: [
        [
          'Votre compte est conservé jusqu’à ce que vous le supprimiez.',
          'Quand vous quittez un commerce ou supprimez votre compte, vos disponibilités, votre salaire, vos compétences, vos heures, vos règles de planification et vos demandes de congé en attente y sont supprimés immédiatement, et vos quarts à venir sont retirés de l’horaire.',
          'Les quarts déjà travaillés restent dans les dossiers du commerce, à votre nom, parce que les employeurs doivent conserver un registre des heures travaillées. Ils disparaissent quand le commerce les supprime.',
          'Quand la personne propriétaire supprime un commerce, ses horaires et sa liste d’équipe sont supprimés immédiatement.',
          'Resend garde une copie des courriels envoyés pendant 30\u00a0jours.',
          'Les copies de sécurité de la base de données, lorsqu’il y en a, sont supprimées dans les 30\u00a0jours.',
        ],
      ] },
      { title: 'Comment l’horaire est créé', blocks: [
        'Quand un·e gestionnaire demande un horaire, un programme en propose un. Il tient compte des quarts dont le commerce a besoin, des disponibilités de chaque personne, des congés, des compétences, des heures souhaitées, des heures travaillées dans les quatre dernières semaines, des limites d’heures, des personnes qui doivent travailler avec quelqu’un d’expérience, des normes du travail, des règles de planification du ou de la gestionnaire et, pour respecter un budget de salaires, du salaire horaire.',
        'Il répartit les heures selon les disponibilités\u00a0: les personnes libres plus souvent reçoivent plus d’heures, jusqu’au nombre souhaité. Il ne connaît ni ne devine votre âge, votre genre, votre santé ou la qualité de votre travail.',
        'Un·e gestionnaire vérifie le résultat, peut tout modifier et décide de le publier. Si vous voulez savoir pourquoi vous avez reçu ou non un quart, ou si vous pensez qu’il y a une erreur, demandez à votre gestionnaire.',
      ] },
      { title: 'Vos droits', blocks: [
        [
          'Obtenir une copie\u00a0: ouvrez Votre compte et appuyez sur «\u00a0Télécharger mes données\u00a0».',
          'Corriger\u00a0: changez votre nom dans Votre compte et vos disponibilités dans l’application. Demandez à votre gestionnaire de corriger le reste.',
          'Supprimer\u00a0: ouvrez Votre compte et appuyez sur «\u00a0Supprimer mon compte\u00a0».',
          'Vous opposer, demander de limiter l’utilisation de vos données ou retirer un consentement\u00a0: écrivez à {email}.',
        ],
        'Vous recevez une réponse dans les 30\u00a0jours, sans frais. Pour les données dont votre employeur est responsable, adressez-vous d’abord à votre gestionnaire\u00a0; ShiftSync l’aide à vous répondre.',
        'Vous pouvez aussi porter plainte auprès de l’autorité de votre lieu de résidence\u00a0: la Commission d’accès à l’information au Québec, la Comissão Nacional de Proteção de Dados (CNPD) au Portugal, ou l’autorité de protection des données de votre pays.',
      ] },
      { title: 'Pourquoi la loi le permet', blocks: [
        'Dans l’Union européenne et au Royaume-Uni, votre compte est nécessaire à l’entente que vous concluez en vous inscrivant. Votre employeur utilise les données de travail pour exécuter votre contrat de travail et respecter ses obligations légales. Les données techniques sont conservées parce que ShiftSync a un intérêt légitime à garder le service sûr.',
      ] },
      { title: 'Comment elles sont protégées', blocks: [
        'Les données sont chiffrées pendant leur transport et là où elles sont conservées. La base de données vérifie elle-même qui peut lire chaque ligne, et ces vérifications sont testées automatiquement avant chaque changement. Si un incident risque de vous causer un préjudice sérieux, vous, votre employeur et l’autorité en êtes avisés sans délai.',
      ] },
      { title: 'Âge', blocks: ['Vous devez avoir au moins 14\u00a0ans pour avoir un compte, ou plus si la loi de votre lieu de résidence l’exige pour travailler.'] },
      { title: 'Changements à cette page', blocks: ['Vous êtes avisé·e par courriel ou dans l’application au moins 30\u00a0jours avant un changement important.'] },
    ],
  },
  terms: {
    lead: 'Voici les règles d’utilisation de ShiftSync, pour les commerces et pour les membres de leurs équipes. La {privacy} explique ce qu’il advient de vos données.',
    sections: [
      { title: 'Avec qui vous concluez cette entente', blocks: ['ShiftSync est exploité par {operator}, {address}. Vous pouvez écrire à {email}. En créant un compte, vous acceptez ces conditions.'] },
      { title: 'Qui peut l’utiliser', blocks: [[
        'Vous devez avoir au moins 14\u00a0ans pour avoir un compte.',
        'Pour créer un commerce dans ShiftSync, vous devez être majeur·e et avoir le droit d’agir au nom de ce commerce.',
        'Un compte est pour une seule personne. Utilisez votre vrai nom, pour que votre équipe sache qui vous êtes, et gardez votre mot de passe pour vous.',
      ]] },
      { title: 'Ce que ShiftSync fait, et ce qu’il ne fait pas', blocks: [
        'ShiftSync aide à planifier les quarts. Il compare les horaires aux normes du travail courantes pour vous aider à repérer les problèmes. Ces vérifications peuvent être incomplètes ou dépassées, et ne sont pas des conseils juridiques.',
        'Le commerce reste responsable de ses horaires, contrats, salaires, pauses et heures de travail, et du respect de la loi. Vérifiez un horaire avant de le publier.',
        'ShiftSync n’est ni une horodateuse ni un registre officiel des heures travaillées.',
      ] },
      { title: 'Si vous gérez un commerce', blocks: [[
        'N’invitez que des personnes qui travaillent pour vous, et dites-leur que vous utilisez ShiftSync et ce que vous y notez à leur sujet.',
        'N’entrez que des renseignements que vous avez le droit de détenir et qui sont nécessaires à la planification. N’entrez jamais de renseignements de santé.',
        'Gardez votre propre copie des registres que la loi vous demande de conserver. Supprimer un commerce supprime tout son contenu.',
        'Vous décidez qui est gestionnaire. Les gestionnaires voient le salaire, les règles et les congés de tout le monde.',
        'L’entente sur les données, à la fin de cette page, fait partie de ces conditions.',
      ]] },
      { title: 'Utilisation acceptable', blocks: ['N’essayez pas de vous introduire dans le système, de lire les données d’autres personnes, de copier le service de façon automatisée, d’envoyer des messages non sollicités ou d’utiliser ShiftSync à des fins illégales. Si vous trouvez un problème de sécurité, écrivez à {email} et laissez le temps de le corriger.'] },
      { title: 'Prix', blocks: ['ShiftSync est gratuit pendant la période d’essai. S’il devient payant, vous en êtes avisé·e au moins 30\u00a0jours à l’avance, et rien ne vous est facturé sans votre accord.'] },
      { title: 'Si quelque chose ne fonctionne pas', blocks: ['ShiftSync est offert tel quel. Il peut être lent ou indisponible, et ses fonctions peuvent changer. Si le service doit prendre fin, vous en êtes avisé·e au moins 30\u00a0jours à l’avance, pour pouvoir sauvegarder ce dont vous avez besoin.'] },
      { title: 'Fin de l’entente', blocks: ['Vous pouvez supprimer votre compte ou votre commerce en tout temps dans l’application. Un compte qui ne respecte pas ces conditions peut être fermé. On vous dit pourquoi, sauf si la loi l’interdit, et vous pouvez demander une nouvelle vérification.'] },
      { title: 'Responsabilité', blocks: [
        'Rien dans ces conditions ne retire des droits que la loi interdit de retirer, ni ne limite la responsabilité pour un préjudice causé intentionnellement ou par une faute lourde.',
        'Autres limites de responsabilité\u00a0: {limits}.',
      ] },
      { title: 'Loi applicable et différends', blocks: ['Ces conditions sont régies par ce qui suit\u00a0: {law}. Si vous utilisez ShiftSync comme consommateur·trice ou comme membre du personnel, vous gardez aussi la protection de la loi de votre lieu de résidence. Écrivez d’abord\u00a0: la plupart des problèmes se règlent ainsi.'] },
      { title: 'Langue', blocks: ['Ces conditions existent en français et en anglais. Au Québec, vous recevez d’abord la version française, et la version anglaise ne s’applique que si vous la choisissez clairement par la suite.'] },
      { title: 'Changements', blocks: ['Vous êtes avisé·e par courriel ou dans l’application au moins 30\u00a0jours avant un changement important. Si vous n’êtes pas d’accord, vous pouvez supprimer votre compte avant son entrée en vigueur.'] },
      { title: 'Entente sur les données, pour les commerces', blocks: [
        'Cette partie s’applique entre le commerce (qui décide pourquoi et comment les données de son équipe sont utilisées) et ShiftSync (qui traite ces données pour le commerce), comme l’exigent l’article\u00a028 du RGPD et l’article\u00a018.3 de la loi québécoise sur la protection des renseignements personnels dans le secteur privé.',
        [
          'Objet\u00a0: planifier les quarts de l’équipe du commerce, aussi longtemps que le commerce utilise ShiftSync. Les données et les personnes concernées sont décrites dans la {privacy}.',
          'Instructions\u00a0: ShiftSync utilise ces données seulement pour fournir le service, selon les réglages du commerce dans l’application, et jamais pour ses propres fins.',
          'Confidentialité\u00a0: seules les personnes qui en ont besoin pour exploiter ou réparer le service y ont accès, et elles doivent en respecter la confidentialité.',
          'Sécurité\u00a0: chiffrement, règles d’accès dans la base de données pour chaque commerce, et tests de ces règles avant chaque changement.',
          'Autres entreprises\u00a0: le commerce accepte Supabase, Vercel et Resend. Il est avisé au moins 30\u00a0jours avant l’ajout d’une autre entreprise, et peut s’y opposer en quittant le service.',
          'Transferts\u00a0: les données quittent l’Union européenne, le Royaume-Uni ou le Québec seulement de la façon décrite dans la {privacy}, avec les protections que la loi exige.',
          'Demandes de l’équipe\u00a0: ShiftSync aide le commerce à y répondre. Chaque personne peut télécharger ou supprimer ses propres données dans l’application.',
          'Incidents\u00a0: ShiftSync avise le commerce sans délai, au plus tard 48\u00a0heures après en avoir pris connaissance, avec ce qui est connu de l’événement.',
          'Fin\u00a0: quand le commerce est supprimé, ses données sont supprimées immédiatement, et des copies de sécurité dans les 30\u00a0jours.',
          'Vérifications\u00a0: ShiftSync répond aux questions raisonnables et fournit ce dont le commerce a besoin pour montrer que ces règles sont respectées.',
        ],
      ] },
    ],
  },
}
