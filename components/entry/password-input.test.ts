import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PasswordInput } from "@/components/entry/password-input";

/*
  The show/hide toggle turns the field into type="text". On a phone a text
  field capitalises the first letter and autocorrects words, so a password
  typed while visible could be saved as something other than what the person
  meant. These attributes must be on the input in both states.
*/
describe("PasswordInput", () => {
  const html = renderToStaticMarkup(createElement(PasswordInput, { id: "password", name: "password" }));

  it("renders a password field that posts under its name", () => {
    expect(html).toMatch(/<input[^>]*type="password"/);
    expect(html).toMatch(/<input[^>]*name="password"/);
  });

  it("turns off capitalisation, autocorrect and spellcheck", () => {
    expect(html).toMatch(/<input[^>]*autocapitalize="none"/i);
    expect(html).toMatch(/<input[^>]*autocorrect="off"/i);
    expect(html).toMatch(/<input[^>]*spellcheck="false"/i);
  });
});
