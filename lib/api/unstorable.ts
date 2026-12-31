/*
  Text the provider certificate API refuses wherever it reads it: control
  characters and lone surrogates. Postgres rejects NUL outright, and none of
  them belong in a credential, a course number or a student's details.
*/
export const UNSTORABLE = /[\p{Cc}\p{Cs}]/u;
