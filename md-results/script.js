const candidates = [
  { key: "moore", name: "Moore", party: "Democratic", partyClass: "party-democratic" },
  { key: "cox", name: "Cox", party: "Republican", partyClass: "party-republican" },
  { key: "ellis", name: "Ellis", party: "Green", partyClass: "party-green" },
  { key: "white", name: "White", party: "Working Class", partyClass: "party-working-class" },
  { key: "others", name: "Others", party: "Other votes", partyClass: "party-other" },
];

const numberFormat = new Intl.NumberFormat("en-US");
const percentageFormat = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
});

function parseCsvLine(line) {
  const fields = [];
  let field = "";
  let inQuotes = false;

  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (character === '"') {
      if (inQuotes && line[index + 1] === '"') {
        field += '"';
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (character === "," && !inQuotes) {
      fields.push(field);
      field = "";
    } else {
      field += character;
    }
  }
  fields.push(field);
  return fields;
}

function parseResults(csv) {
  const lines = csv.trim().split(/\r?\n/);
  const headers = parseCsvLine(lines.shift());
  const requiredHeaders = ["jurisdiction", ...candidates.map(({ key }) => key), "total"];

  if (requiredHeaders.some((header) => !headers.includes(header))) {
    throw new Error("The results CSV is missing one or more required columns.");
  }

  return lines.map((line) => {
    const values = parseCsvLine(line);
    const row = Object.fromEntries(headers.map((header, index) => [header, values[index]]));
    for (const { key } of candidates) {
      row[key] = Number(row[key]);
    }
    row.total = Number(row.total);

    if (!row.jurisdiction || !Number.isFinite(row.total) ||
        candidates.some(({ key }) => !Number.isFinite(row[key]))) {
      throw new Error("The results CSV contains an invalid row.");
    }
    return row;
  });
}

function percentage(votes, total) {
  return total === 0 ? "0.00%" : `${percentageFormat.format((votes / total) * 100)}%`;
}

function getWinners(counts) {
  const individualCandidates = candidates.filter(({ key }) => key !== "others");
  const winningVoteCount = Math.max(...individualCandidates.map(({ key }) => counts[key]));
  return individualCandidates.filter(({ key }) => counts[key] === winningVoteCount);
}

function renderWinnerSummary(winners, counts, total, jurisdiction) {
  const isTie = winners.length > 1;
  const label = isTie ? `${jurisdiction} tie` : `${jurisdiction} winner`;
  const winnerNames = winners.map(({ key, name, party, partyClass }) => `
    <span class="winner-person">
      <strong>${name}</strong>
      <span class="party-label ${partyClass}">${party}</span>
    </span>
  `).join("");

  return `
    <span class="winner-caption">${label}</span>
    <span class="winner-details">
      ${winnerNames}
      <span class="winner-share">${percentage(counts[winners[0].key], total)} of votes</span>
    </span>
  `;
}

function escapeHtml(value) {
  return value.replace(/[&<>"]/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
  })[character]);
}

function renderStatewide(rows) {
  const totals = rows.reduce(
    (result, row) => {
      result.total += row.total;
      for (const { key } of candidates) result[key] += row[key];
      return result;
    },
    Object.fromEntries([["total", 0], ...candidates.map(({ key }) => [key, 0])]),
  );

  const winners = getWinners(totals);
  const winnerTag = winners.length > 1 ? "Co-winner" : "Winner";
  document.querySelector("#statewide-total").textContent = numberFormat.format(totals.total);
  document.querySelector("#statewide-winner").innerHTML =
    renderWinnerSummary(winners, totals, totals.total, "State");
  document.querySelector("#statewide-results").innerHTML = candidates
    .map(({ key, name, party, partyClass }) => {
      const isWinner = winners.some((winner) => winner.key === key);
      return `
      <tr class="${isWinner ? "winning-row" : ""}">
        <th scope="row">
          <span class="candidate-cell">
            <span class="candidate-name">${name}</span>
            <span class="party-label ${partyClass}">${party}</span>
            ${isWinner ? `<span class="winner-tag">${winnerTag}</span>` : ""}
          </span>
        </th>
        <td>${numberFormat.format(totals[key])}</td>
        <td>${percentage(totals[key], totals.total)}</td>
      </tr>
    `;
    })
    .join("");
}

function renderCounty(row) {
  const container = document.querySelector("#county-results");
  if (!row) {
    container.innerHTML = '<p class="empty-state">Choose a county to see its candidate percentages.</p>';
    return;
  }

  const winners = getWinners(row);
  const winnerKeys = new Set(winners.map(({ key }) => key));
  container.innerHTML = `
    <div class="county-summary">
      <h3>${escapeHtml(row.jurisdiction)}</h3>
      <p>${numberFormat.format(row.total)} total votes</p>
    </div>
    <div class="winner-summary county-winner-summary">
      ${renderWinnerSummary(winners, row, row.total, "County")}
    </div>
    <div class="candidate-grid">
      ${candidates.map(({ key, name, party, partyClass }) => `
        <article class="candidate-card ${partyClass}${winnerKeys.has(key) ? " county-winner" : ""}">
          <h4>
            <span class="candidate-name">${name}</span>
            <span class="party-label ${partyClass}">${party}</span>
          </h4>
          <p class="candidate-percentage">${percentage(row[key], row.total)}</p>
          <p class="candidate-votes">${numberFormat.format(row[key])} votes</p>
        </article>
      `).join("")}
    </div>
  `;
}

async function loadResults() {
  const status = document.querySelector("#status");
  try {
    const response = await fetch("GG26-governor.csv");
    if (!response.ok) {
      throw new Error(`Could not load the results CSV (HTTP ${response.status}).`);
    }

    const rows = parseResults(await response.text());
    if (rows.length === 0) throw new Error("The results CSV contains no county data.");

    renderStatewide(rows);
    const select = document.querySelector("#county-select");
    for (const row of rows) {
      const option = document.createElement("option");
      option.value = row.jurisdiction;
      option.textContent = row.jurisdiction;
      select.append(option);
    }
    select.addEventListener("change", () => {
      renderCounty(rows.find((row) => row.jurisdiction === select.value));
    });

    document.querySelector("#results").hidden = false;
    status.hidden = true;
  } catch (error) {
    status.textContent = `Unable to display results: ${error.message} Open this page through a local web server so it can load the CSV.`;
    status.classList.add("status-error");
  }
}

loadResults();