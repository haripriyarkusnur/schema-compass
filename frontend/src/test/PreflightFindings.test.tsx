import { render, screen } from "@testing-library/react";
import { PreflightFindings } from "../components/DocumentsView";

describe("PreflightFindings", () => {
  it("colours findings by severity and labels them in text", () => {
    render(
      <PreflightFindings
        lang="en"
        preflight={{
          ready_to_submit: false,
          missing_documents: [],
          checked_documents: [],
          findings: [
            { code: "DOB_MISMATCH", severity: "error", field: "dob", documents: [], values: [], message: "Dates differ" },
            { code: "NAME_ORDER", severity: "warning", field: "name", documents: [], values: [], message: "Order differs" },
          ],
        }}
      />,
    );
    expect(screen.getByText(/Fix before submitting/)).toBeInTheDocument();
    expect(screen.getByText(/Dates differ/).closest("li")).toHaveClass("sev-error");
    expect(screen.getByText(/Order differs/).closest("li")).toHaveClass("sev-warning");
  });
});
