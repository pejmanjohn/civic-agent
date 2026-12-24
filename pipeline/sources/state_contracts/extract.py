"""One contract from the state's yearly list: the one that pays Public Consulting Group to hand out Medicaid money."""
import json
import sys
from datetime import date
from pathlib import Path
from urllib.parse import urlencode

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from state_operating_budget.fiscal import check, contract, fetch

SID = HERE.name
PAGE = "https://data.wa.gov/Procurements-and-Contracts/Agency-Contracts-Fiscal-Year-2025/6fx9-ncas"
QUERY = "https://data.wa.gov/resource/6fx9-ncas.json?" + urlencode(
    {"$where": "agency_contract_no='K1848' AND agency_number_agency_name like '107%'", "$limit": 100})
# The first version of the work order and the change that added the money to hand out.
PARTS = {"K1848-0-2": ("First agreement", "Financial Executor", 2483065), "K1848-0-2-1": ("Added for payments and costs", "admin costs and incentives", 1536393935)}


def main():
    found = {r["agency_contract_amendment"]: r for r in json.loads(fetch(QUERY))}
    rows = []
    for number, (name, words, amount) in PARTS.items():
        row = found[number]
        check(number, (words in row["purpose_of_the_contract_1"], int(float(row["cost_of_contract"]))), (True, amount))
        rows.append(dict(government_id="wa", measure_id="payment_agent_contract", category=name, period_type="calendar_year", period="2017",
                         value=amount, status="final", data_through=""))
    check("hospital program is paid through the contract", "MQIP incentives being distributed through" in found["K1848-0-2-4"]["purpose_of_the_contract_1"], True)
    measure = dict(
        id="payment_agent_contract", source_id=SID, label="Contract to hand out Medicaid project money", unit="usd", basis="enacted_budget",
        definition="Health Care Authority contract K1848 with Public Consulting Group, work order 2. The first agreement began in May 2017 and the change in August 2017. "
                   "The change covered running costs and the payments to be handed out. Later changes raised and lowered it. A contract's value is not what was paid.")
    source = dict(
        id=SID, title="State agency contracts", publisher="Washington Department of Enterprise Services", url=PAGE,
        retrieved_at=date.today().isoformat(), data_through="FY2025", update_cadence="Yearly",
        covers="The contract the Health Care Authority uses to hand out money from its Medicaid projects, from the state's list of agency contracts for the year ending June 2025.",
        leaves_out="Every other contract on the list, what was paid under each one, and anything signed after June 2025.")
    folder = contract.write_source(source, [measure], rows, [dict(id="wa", kind="state", name="Washington", county="")], [])
    check("contract", contract.problems([contract.read_source(folder)]), [])
    print(rows)


if __name__ == "__main__":
    main()
