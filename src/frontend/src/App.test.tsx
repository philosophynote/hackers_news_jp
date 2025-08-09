import React from "react";
import { render, screen } from "@testing-library/react";
import App from "./App";

test("renders Hacker News Japanese Summarizer title", () => {
  render(<App />);
  const titleElement = screen.getByText(/Hacker News Japanese Summarizer/i);
  expect(titleElement).toBeInTheDocument();
});
