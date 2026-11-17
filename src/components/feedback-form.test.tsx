import {cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {ScopedFeedback} from "./feedback-form";
import {NOTICE,PURPOSE} from "@/lib/feedback-contract";
const {transport}=vi.hoisted(()=>({transport:vi.fn()}));
vi.mock("@/lib/feedback-client",async(importOriginal)=>({...await importOriginal<object>(),feedbackTransport:transport}));
beforeEach(()=>{transport.mockReset();transport.mockResolvedValueOnce({enabled:false,revision:0,notice:NOTICE,purpose:PURPOSE,scope:"a".repeat(64)}).mockResolvedValueOnce({enabled:true,revision:1,notice:NOTICE,purpose:PURPOSE,scope:"a".repeat(64)});});
afterEach(cleanup);
it("shows disclosure before opt-in, renders no input until granted, and requires preview confirmation",async()=>{
  render(<ScopedFeedback tenant="tenant"/>);expect(screen.queryByRole("textbox")).toBeNull();expect(screen.getByText(/180 days/)).toBeTruthy();
  await waitFor(()=>expect(screen.getByRole("button",{name:"Enable human reports"})).not.toBeDisabled());fireEvent.click(screen.getByRole("button",{name:"Enable human reports"}));
  await screen.findByLabelText("Title");fireEvent.change(screen.getByLabelText("Title"),{target:{value:"Menu closes"}});fireEvent.change(screen.getByLabelText("Description"),{target:{value:"Menu problem private@example.com"}});
  fireEvent.click(screen.getByRole("button",{name:"Prepare local preview"}));expect(screen.getByText("Menu problem [removed email]")).toBeTruthy();expect(transport).toHaveBeenCalledTimes(2);expect(screen.getByRole("button",{name:"Send report"})).toBeDisabled();
  fireEvent.click(screen.getByRole("checkbox"));expect(screen.getByRole("button",{name:"Send report"})).not.toBeDisabled();
  fireEvent.change(screen.getByLabelText("Title"),{target:{value:"Edited title"}});expect(screen.queryByRole("button",{name:"Send report"})).toBeNull();
});
it("withdrawal removes all entered text immediately",async()=>{
  render(<ScopedFeedback tenant="tenant"/>);await waitFor(()=>expect(screen.getByRole("button",{name:"Enable human reports"})).not.toBeDisabled());fireEvent.click(screen.getByRole("button",{name:"Enable human reports"}));await screen.findByLabelText("Title");fireEvent.change(screen.getByLabelText("Title"),{target:{value:"Private draft"}});
  transport.mockRejectedValue(Error("unavailable"));fireEvent.click(screen.getByRole("button",{name:/Stop human/}));expect(screen.queryByRole("textbox")).toBeNull();await screen.findByText(/Remote withdrawal is not confirmed/);
});
