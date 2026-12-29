// Privacy policy and terms, in English. fr-CA.js must have the same structure (a test checks).
// A block is a paragraph (string), a list (array) or a table ({ head, rows }).
// {operator} {address} {email} {law} come from details.js; {privacy} {terms} are links.
export default {
  privacy: {
    lead: 'ShiftSync helps small businesses plan their team’s shifts. This page says what is stored about you, who sees it, and how to get a copy or have it deleted.',
    sections: [
      { title: 'Who is responsible', blocks: [
        '{operator}, {address}, runs ShiftSync and is the person in charge of protecting personal information. Write to {email} with any question or request about your data.',
        'The business you work for decides what to record about its team, and why. It is responsible for your shifts, hours, pay, skills, availability and time off, and ShiftSync handles those on its behalf. ShiftSync is responsible for your account: your name, username, email address and password.',
      ] },
      { title: 'What is stored', blocks: [
        { head: ['What', 'Details', 'Who enters it', 'Why'], rows: [
          ['Your account', 'Name, username, email address, language, your password in scrambled form that nobody can read, and the invite code you signed up with, until it’s used', 'You', 'So you can sign in and your team knows who you are'],
          ['Work details', 'The business you’re in, whether you’re a manager, hours you’d like, hour limit, type of contract, skills, pay per hour, and whether you should work alongside someone experienced', 'Your manager', 'To plan shifts and estimate wages'],
          ['Planning rules', 'For example, two people who shouldn’t be scheduled together', 'Your manager', 'To plan shifts'],
          ['Availability and time off', 'When you can work, the dates you ask for, and a reason if you choose to give one', 'You', 'So you aren’t scheduled when you can’t work'],
          ['Shifts', 'Dates, times and breaks', 'Your manager, with the automatic planner', 'To run the business and tell you when you work'],
          ['Technical records', 'Internet address, type of browser and time of each request', 'Recorded automatically', 'To keep the service working and safe'],
        ] },
        'ShiftSync doesn’t ask for identity numbers, bank details, health information or your location. Please don’t write health details in a time-off reason: “appointment” is enough.',
        'There are no ads, no advertising cookies and no trackers. The app keeps a few things in your own browser so that it works, such as your sign-in, your language and the business you opened last.',
      ] },
      { title: 'Who can see it', blocks: [
        [
          'Your managers see your work details, availability, time off with its reason, and shifts. They don’t see your email address or password.',
          'Colleagues in the same business see your name, your skills and whether you’re a manager. They also see your published shifts, unless the business turned that off. They don’t see your pay, hours, availability, time off or any rules about you.',
          'The companies in the table below, which run parts of the service for ShiftSync.',
          'The person who runs ShiftSync, only to fix a problem, answer your request, or when the law requires it.',
        ],
        { head: ['Company', 'What it does', 'What it handles', 'Where'], rows: [
          ['Supabase', 'Database and sign-in', 'Everything in the table above', 'London, United Kingdom'],
          ['Vercel', 'Delivers the website to your browser', 'Technical records only', 'United States and other countries'],
          ['Resend', 'Sends emails', 'Your email address, your name and the shifts or answer in the email', 'United States'],
        ] },
        'Your data is never sold, and never used for advertising.',
      ] },
      { title: 'Where it is stored', blocks: [
        'The database is in London. The European Commission has decided that the United Kingdom protects personal data well enough for it to be sent there from the European Union, until 27 December 2031. Vercel and Resend work in the United States under the European Commission’s standard contract terms.',
        'If you’re in Quebec, this means your information is handled outside Quebec.',
      ] },
      { title: 'How long it is kept', blocks: [
        [
          'Your account is kept until you delete it.',
          'When you leave a business or delete your account, your availability, pay, skills, hours, planning rules and waiting time-off requests there are deleted right away, and your coming shifts are taken off the schedule.',
          'Shifts you already worked stay in the business’s records under your name, because employers must keep working-time records. They go when the business deletes them.',
          'When the owner deletes a business, its schedules and team list are deleted right away.',
          'Resend keeps a copy of sent emails for 30 days.',
          'Safety copies of the database, when they are made, are deleted within 30 days.',
        ],
      ] },
      { title: 'How the schedule is made', blocks: [
        'When a manager asks for a schedule, a program suggests one. It looks at the shifts the business needs, when each person can work, time off, skills, the hours each person would like, hours worked in the last four weeks, hour limits, who should work alongside someone experienced, labour rules, the manager’s own planning rules and, to stay within a wage budget, pay per hour.',
        'It shares hours by availability: people who are free more often get more hours, up to what they’d like. It doesn’t know or guess your age, gender, health, or how well you work.',
        'A manager checks the result, can change anything, and decides to publish it. If you want to know why you were or weren’t given a shift, or you think it’s wrong, ask your manager.',
      ] },
      { title: 'Your rights', blocks: [
        [
          'Get a copy: open Your account and press “Download my data”.',
          'Correct it: change your name in Your account and your availability in the app. Ask your manager to correct the rest.',
          'Delete it: open Your account and press “Delete my account”.',
          'Object, ask for limits on how your data is used, or take back a consent: write to {email}.',
        ],
        'You get an answer within 30 days, free of charge. For data your employer is responsible for, ask your manager first; ShiftSync helps them answer.',
        'You can also complain to the authority where you live: the Comissão Nacional de Proteção de Dados (CNPD) in Portugal, the Commission d’accès à l’information in Quebec, or your own country’s data protection authority.',
      ] },
      { title: 'Why the law allows this', blocks: [
        'In the European Union and the United Kingdom, your account is needed for the agreement you make when you sign up. Your employer uses work data to carry out your work contract and its legal duties. Technical records are kept because ShiftSync has a legitimate interest in keeping the service safe.',
      ] },
      { title: 'Keeping it safe', blocks: [
        'Data is encrypted while it travels and where it is stored. The database itself checks who may read each row, and those checks are tested automatically before every change. If something goes wrong that could seriously harm you, you, your employer and the authority are told without delay.',
      ] },
      { title: 'Age', blocks: ['You must be at least 14 to have an account, or older if the law where you live requires it for work.'] },
      { title: 'Changes to this page', blocks: ['You’re told by email or in the app at least 30 days before an important change.'] },
    ],
  },
  terms: {
    lead: 'These are the rules for using ShiftSync, for businesses and for the people on their teams. The {privacy} explains what happens with your data.',
    sections: [
      { title: 'Who this agreement is with', blocks: ['ShiftSync is run by {operator}, {address}. You can write to {email}. By creating an account you accept these terms.'] },
      { title: 'Who can use it', blocks: [[
        'You must be at least 14 to have an account.',
        'To create a business in ShiftSync you must be an adult and allowed to act for that business.',
        'One account is for one person. Use your real name, so your team knows who you are, and keep your password to yourself.',
      ]] },
      { title: 'What ShiftSync does, and what it doesn’t', blocks: [
        'ShiftSync helps plan shifts. It checks schedules against common labour rules to help you spot problems. Those checks can be incomplete or out of date, and they are not legal advice.',
        'The business stays responsible for its schedules, contracts, pay, breaks and working hours, and for following the law. Check a schedule before you publish it.',
        'ShiftSync is not a time clock and not an official record of hours worked.',
      ] },
      { title: 'If you run a business', blocks: [[
        'Only invite people who work for you, and tell them that you use ShiftSync and what you record about them.',
        'Only enter details you’re allowed to hold and need for planning. Never enter health information.',
        'Keep your own copy of the records the law asks you to keep. Deleting a business deletes everything in it.',
        'You decide who is a manager. Managers can see everyone’s pay, rules and time off.',
        'The data agreement at the end of this page is part of these terms.',
      ]] },
      { title: 'Fair use', blocks: ['Don’t try to break in, read other people’s data, copy the service automatically, send unwanted messages, or use ShiftSync for anything illegal. If you find a security problem, please write to {email} and give time to fix it.'] },
      { title: 'Price', blocks: ['ShiftSync is free while it is being tested. If it starts to cost money, you’re told at least 30 days before, and you’re never charged unless you agree to it.'] },
      { title: 'If something doesn’t work', blocks: ['ShiftSync is offered as it is. It can be slow or unavailable, and features can change. If the service is going to stop, you’re told at least 30 days before, so you can save what you need.'] },
      { title: 'Ending', blocks: ['You can delete your account or your business at any time in the app. An account that breaks these terms can be closed. You’re told why, unless the law forbids it, and you can ask for it to be looked at again.'] },
      { title: 'Responsibility', blocks: [
        'Nothing in these terms takes away rights that the law says can’t be taken away, or limits responsibility for harm caused on purpose or by gross negligence.',
        'Other limits on responsibility: {limits}.',
      ] },
      { title: 'Law and disputes', blocks: ['These terms follow {law}. If you use ShiftSync as a consumer or an employee, you also keep the protection of the law where you live. Please write first: most problems can be solved that way.'] },
      { title: 'Language', blocks: ['These terms exist in French and English. In Quebec you receive the French version first, and the English version only applies if you clearly choose it after that.'] },
      { title: 'Changes', blocks: ['You’re told by email or in the app at least 30 days before an important change. If you don’t agree, you can delete your account before it starts.'] },
      { title: 'Data agreement for businesses', blocks: [
        'This part applies between the business (which decides why and how its team’s data is used) and ShiftSync (which handles that data for the business), as Article 28 of the GDPR and section 18.3 of Quebec’s private sector privacy act require.',
        [
          'What it covers: planning shifts for the business’s team, for as long as the business uses ShiftSync. The data and the people are described in the {privacy}.',
          'Instructions: ShiftSync uses this data only to provide the service, as the business sets it up in the app, and never for its own purposes.',
          'Confidentiality: only people who need access to run or repair the service get it, and they must keep it confidential.',
          'Security: encryption, access rules in the database for every business, and tests of those rules before each change.',
          'Other companies: the business accepts Supabase, Vercel and Resend. It is told at least 30 days before another one is added, and can object by leaving.',
          'Transfers: data leaves the European Union, the United Kingdom or Quebec only as described in the {privacy}, with the safeguards the law requires.',
          'Requests from the team: ShiftSync helps the business answer them. Each person can download or delete their own data in the app.',
          'Incidents: ShiftSync tells the business without delay, and at the latest 48 hours after finding out, with what is known about what happened.',
          'The end: when the business is deleted, its data is deleted right away, and from safety copies within 30 days.',
          'Checks: ShiftSync answers reasonable questions and gives what the business needs to show that these rules are followed.',
        ],
      ] },
    ],
  },
}
