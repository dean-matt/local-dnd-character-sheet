import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setRolling } from "../../lib/rolling.ts";
import { renderWithClient } from "../../test/renderWithClient.tsx";
import { stubFetch, stubFetchByUrl } from "../../test/stubFetch.ts";
import { OnRolled, RollingFor, RollingSpell } from "../rollerContext.ts";
import { RulesText } from "./RulesText.tsx";

describe("RulesText", () => {
  it("renders plain text with no markup", () => {
    renderWithClient(<RulesText text="plain prose" />);
    expect(screen.getByText("plain prose")).toBeInTheDocument();
  });

  it("renders every token kind tier 1 produces", () => {
    const { container } = renderWithClient(
      <RulesText text="{@b Bold} and {@dc 15} save against {@spell fireball} for {@damage 8d6}." />,
    );

    // style: bold renders as its element
    expect(screen.getByText("Bold").tagName).toBe("STRONG");
    // a computed text token
    expect(container).toHaveTextContent("DC 15");
    // ref: unlinked display text, its name and source carried as data attributes
    const ref = screen.getByText("fireball");
    expect(ref.tagName).toBe("SPAN");
    expect(ref).toHaveAttribute("data-tag", "spell");
    expect(ref).toHaveAttribute("data-name", "fireball");
    // roll: unlinked display text, its notation carried the same way
    const roll = screen.getByText("8d6");
    expect(roll.tagName).toBe("SPAN");
    expect(roll).toHaveAttribute("data-notation", "8d6");
    expect(roll).toHaveAttribute("data-rollable", "true");
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("degrades an unknown tag to plain text instead of throwing", () => {
    expect(() => renderWithClient(<RulesText text="{@notarealtag surprise}" />)).not.toThrow();
    expect(screen.getByText("surprise")).toBeInTheDocument();
  });

  it("maps every formatting tag to the element it means", () => {
    renderWithClient(
      <RulesText
        text="{@i italic} {@u underline} {@u2 dblunder} {@s strike} {@s2 dblstrike}
          {@sup sup} {@sub sub} {@kbd key} {@highlight hi} {@code mono}"
      />,
    );
    expect(screen.getByText("italic").tagName).toBe("EM");
    expect(screen.getByText("underline").tagName).toBe("U");
    expect(screen.getByText("dblunder").tagName).toBe("U");
    expect(screen.getByText("dblunder")).toHaveClass("decoration-double");
    expect(screen.getByText("strike").tagName).toBe("S");
    expect(screen.getByText("dblstrike").tagName).toBe("S");
    expect(screen.getByText("dblstrike")).toHaveClass("decoration-double");
    expect(screen.getByText("sup").tagName).toBe("SUP");
    expect(screen.getByText("sub").tagName).toBe("SUB");
    expect(screen.getByText("key").tagName).toBe("KBD");
    expect(screen.getByText("hi").tagName).toBe("MARK");
    expect(screen.getByText("mono").tagName).toBe("CODE");
  });
});

describe("reference resolution", () => {
  afterEach(() => vi.unstubAllGlobals());

  const FIREBALL = {
    name: "Fireball",
    source: "PHB",
    entries: [{ type: "list", items: ["A bright streak flashes from your {@b finger}."] }],
    path: "/spells/Fireball/PHB",
  };

  const requested = (fetchMock: ReturnType<typeof vi.fn>) =>
    fetchMock.mock.calls.map(([url, init]) => [url, JSON.parse(init.body).refs]);

  it("asks for a feature by its whole key, and tells apart two at different levels", async () => {
    const asi = (level: number) => ({
      name: "Ability Score Improvement",
      source: "PHB",
      entries: [`Level ${level}.`],
      path: `/classes/Fighter/PHB/features/Ability%20Score%20Improvement/PHB/${level}`,
    });
    const fetchMock = stubFetchByUrl({ "/api/refs/resolve": { refs: [asi(4), asi(6)] } });
    renderWithClient(
      <MemoryRouter>
        <RulesText text="{@classFeature Ability Score Improvement|Fighter||4||At 4} and {@classFeature Ability Score Improvement|Fighter||6||at 6}" />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "at 6" }));
    expect(requested(fetchMock)).toEqual([
      [
        "/api/refs/resolve",
        [4, 6].map((level) => ({
          tag: "classFeature",
          name: "Ability Score Improvement",
          owner: { className: "Fighter", level },
        })),
      ],
    ]);

    fireEvent.click(screen.getByRole("button", { name: "Open Ability Score Improvement" }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith("/api/classes/Fighter/PHB/at/6", undefined),
    );
  });

  it("asks for a deity by its pantheon, and opens the one it names", async () => {
    const tyr = (pantheon: string) => ({
      name: "Tyr",
      source: "PHB",
      entries: [`Of ${pantheon}.`],
      path: `/catalog/deity/Tyr/PHB/${encodeURIComponent(pantheon)}`,
    });
    const fetchMock = stubFetchByUrl({
      "/api/refs/resolve": { refs: [tyr("Forgotten Realms"), tyr("Norse")] },
    });
    renderWithClient(
      <MemoryRouter>
        <RulesText text="{@deity Tyr} and {@deity Tyr|norse|PHB|the Norse Tyr}" />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "the Norse Tyr" }));
    expect(requested(fetchMock)).toEqual([
      [
        "/api/refs/resolve",
        [
          { tag: "deity", name: "Tyr" },
          { tag: "deity", name: "Tyr", source: "PHB", qualifier: "norse" },
        ],
      ],
    ]);

    fireEvent.click(screen.getByRole("button", { name: "Open Tyr" }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/catalog/deity/Tyr/PHB?qualifier=Norse",
        undefined,
      ),
    );
  });

  it("opens a resolved reference onto the row's prose, and from there its detail", async () => {
    const shield = {
      name: "Shield",
      source: "PHB",
      entries: ["A barrier."],
      path: "/spells/Shield/PHB",
    };
    const byUrl = stubFetchByUrl({
      "/api/refs/resolve": { refs: [FIREBALL] },
      "/api/spells/Fireball/PHB": {
        name: "Fireball",
        source: "PHB",
        edition: "classic",
        level: 3,
        school: "V",
        concentration: false,
        ritual: false,
        json: {
          name: "Fireball",
          source: "PHB",
          level: 3,
          school: "V",
          duration: [{ type: "instant" }],
          entries: ["A bright streak, warded by {@spell shield}."],
        },
      },
    });
    vi.stubGlobal("fetch", (url: RequestInfo | URL, init?: RequestInit) =>
      String(init?.body).includes("shield")
        ? Promise.resolve(new Response(JSON.stringify({ refs: [shield] })))
        : byUrl(url, init),
    );
    // The detail's "Add to…" and Edit read the route.
    renderWithClient(
      <MemoryRouter>
        <p>
          <RulesText text="Cast {@spell fireball}." />
        </p>
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "fireball" }));
    const popover = screen.getByRole("group", { name: "Fireball (PHB)" });
    expect(popover).toHaveTextContent("A bright streak flashes from your finger.");
    expect(popover.querySelector("p, ul, div")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Open Fireball" }));
    const dialog = await screen.findByRole("dialog", { name: "Fireball" });
    // The detail resolves its own references, rather than reading the sheet's.
    expect(await within(dialog).findByRole("button", { name: "shield" })).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "fireball" })).toHaveFocus();
  });

  it("offers no detail for a row nothing shows", async () => {
    stubFetchByUrl({
      "/api/refs/resolve": { refs: [{ name: "Blinded", source: "XPHB", entries: ["Can't see."] }] },
    });
    renderWithClient(<RulesText text="{@condition blinded|XPHB}" />);

    fireEvent.click(await screen.findByRole("button", { name: "blinded" }));
    expect(screen.getByRole("group", { name: "Blinded (XPHB)" })).toHaveTextContent("Can't see.");
    expect(screen.queryByRole("button", { name: /^Open/ })).not.toBeInTheDocument();
  });

  it("opens a rules lookup's catalog row from its popover", async () => {
    stubFetchByUrl({
      "/api/refs/resolve": {
        refs: [
          {
            name: "Restrained",
            source: "XPHB",
            entries: ["Your Speed is 0."],
            path: "/catalog/condition/Restrained/XPHB",
          },
        ],
      },
      "/api/catalog/condition/Restrained/XPHB": {
        type: "condition",
        name: "Restrained",
        source: "XPHB",
        edition: "one",
        json: { entries: ["Your Speed is 0."] },
      },
    });
    renderWithClient(
      <MemoryRouter>
        <RulesText text="{@condition Restrained|XPHB}" />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "Restrained" }));
    fireEvent.click(screen.getByRole("button", { name: "Open Restrained" }));
    const dialog = await screen.findByRole("dialog", { name: "Restrained" });
    expect(await within(dialog).findByText("Your Speed is 0.")).toBeInTheDocument();
    expect(within(dialog).getByText("Condition")).toBeInTheDocument();
  });

  it("keeps a row with neither prose nor a detail as text, rather than a popover of its name", async () => {
    const fetchMock = stubFetchByUrl({
      "/api/refs/resolve": { refs: [{ name: "Goblin", source: "MM", entries: [] }] },
    });
    renderWithClient(<RulesText text="A {@creature goblin} attacks." />);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByText("goblin")).toHaveAttribute("data-tag", "creature"));
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("leaves every reference as its display text when resolution fails", async () => {
    const fetchMock = stubFetch(new Response(JSON.stringify({ error: "bad" }), { status: 400 }));
    renderWithClient(<RulesText text="Cast {@spell fireball}." />);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(screen.getByText("fireball")).toHaveAttribute("data-tag", "spell");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("asks nothing of a block with no references", () => {
    const fetchMock = stubFetch(new Response("{}"));
    renderWithClient(<RulesText text="{@b plain} prose" />);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  describe("click to roll", () => {
    afterEach(() => vi.unstubAllGlobals());

    const entry = (total: number) => ({
      id: 1,
      characterId: "1",
      characterName: "Vex",
      rolledAt: "2026-01-01T00:00:00.000Z",
      label: "x",
      notation: "x",
      total,
      dice: [],
      modifier: 0,
      critical: false,
    });

    function onSheet(text: string) {
      return renderWithClient(
        <RollingFor value="c1">
          <RulesText text={text} />
        </RollingFor>,
      );
    }

    it("shows a roll as plain text, notation kept, with rolling off", () => {
      setRolling(false);
      onSheet("Deals {@damage 2d6+3}.");

      expect(screen.queryByRole("button")).not.toBeInTheDocument();
      expect(screen.getByText("2d6+3")).toHaveAttribute("data-notation", "2d6+3");
    });

    it("rolls and records the roll, showing no result beside the button", async () => {
      const fetchMock = stubFetch(new Response(JSON.stringify(entry(9)), { status: 201 }));
      onSheet("Deals {@damage 2d6+3}.");
      fireEvent.click(screen.getByRole("button", { name: "Roll 2d6+3" }));

      await waitFor(() => expect(fetchMock).toHaveBeenCalled());
      const [url, init] = fetchMock.mock.calls.at(-1) as [string, RequestInit];
      expect(url).toBe("/api/characters/c1/rolls");
      expect(init.method).toBe("POST");
      const body = JSON.parse(String(init.body));
      expect(body).toMatchObject({ type: "damage", notation: "2d6+3", modifier: 3 });
      expect(body.dice).toHaveLength(2);
      expect(screen.getByRole("status")).toBeEmptyDOMElement();
    });

    it.each([
      ["{@hit 5}", "Roll +5", "attack"],
      ["{@damage 1d6}", "Roll 1d6", "damage"],
      ["{@scaledamage 2d6|2-9|1d6}", "Roll 1d6", "damage"],
      ["{@savingThrow con 3}", "Roll +3", "save"],
      ["{@skillCheck survival 4}", "Roll +4", "check"],
      ["{@dice 1d4}", "Roll 1d4", "dice"],
      ["{@d20 2}", "Roll +2", "dice"],
      ["{@scaledice 2d6|1-9|1d6}", "Roll 1d6", "dice"],
    ])(
      "records %s, rolled by its %s button, as type %s with no origin",
      async (text, name, type) => {
        const fetchMock = stubFetch(new Response(JSON.stringify(entry(9)), { status: 201 }));
        onSheet(text);
        fireEvent.click(screen.getByRole("button", { name }));

        await waitFor(() => expect(fetchMock).toHaveBeenCalled());
        const [, init] = fetchMock.mock.calls.at(-1) as [string, RequestInit];
        const body = JSON.parse(String(init.body));
        expect(body).toMatchObject({ type });
        expect(body).not.toHaveProperty("origin");
      },
    );

    it.each([
      ["{@hit 5}", "Roll +5", "spell-attack"],
      ["{@damage 1d6}", "Roll 1d6", "spell-damage"],
      ["{@scaledamage 2d6|2-9|1d6}", "Roll 1d6", "spell-damage"],
      ["{@savingThrow con 3}", "Roll +3", "save"],
      ["{@dice 1d4}", "Roll 1d4", "dice"],
    ])(
      "records %s in a spell's text, rolled by its %s button, as type %s from the spell",
      async (text, name, type) => {
        const fetchMock = stubFetch(new Response(JSON.stringify(entry(9)), { status: 201 }));
        renderWithClient(
          <RollingFor value="c1">
            <RollingSpell value="Fire Bolt">
              <RulesText text={text} />
            </RollingSpell>
          </RollingFor>,
        );
        fireEvent.click(screen.getByRole("button", { name }));

        await waitFor(() => expect(fetchMock).toHaveBeenCalled());
        const [, init] = fetchMock.mock.calls.at(-1) as [string, RequestInit];
        expect(JSON.parse(String(init.body))).toMatchObject({ type, origin: "Fire Bolt" });
      },
    );

    it("hands the recorded roll to its listener", async () => {
      stubFetch(new Response(JSON.stringify(entry(9)), { status: 201 }));
      const onRolled = vi.fn();
      renderWithClient(
        <RollingFor value="c1">
          <OnRolled value={onRolled}>
            <RulesText text="{@damage 1d4}" />
          </OnRolled>
        </RollingFor>,
      );
      fireEvent.click(screen.getByRole("button"));
      await waitFor(() => expect(onRolled).toHaveBeenCalledWith(entry(9)));
    });

    it("says so beside the button when the roll could not be recorded", async () => {
      stubFetch(new Response(JSON.stringify({ error: "down" }), { status: 500 }));
      onSheet("{@damage 1d4}");
      fireEvent.click(screen.getByRole("button"));
      await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("not logged"));
    });

    it("keeps a live region present before any roll", () => {
      onSheet("{@damage 1d4}");
      expect(screen.getByRole("status")).toBeEmptyDOMElement();
    });

    it("renders a non-rollable token as text", () => {
      const { container } = onSheet("{@dc 15}");
      expect(container).toHaveTextContent("DC 15");
      expect(screen.queryByRole("button")).not.toBeInTheDocument();
    });

    it("renders notation the dice cannot roll as text", () => {
      onSheet("{@damage 8d6 fire} {@damage 0d0}");
      expect(screen.queryAllByRole("button")).toHaveLength(0);
    });
  });

  it("renders a rollable token as text where no character is open", () => {
    renderWithClient(<RulesText text="{@damage 8d6}" />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByText("8d6")).toHaveAttribute("data-notation", "8d6");
  });
});
