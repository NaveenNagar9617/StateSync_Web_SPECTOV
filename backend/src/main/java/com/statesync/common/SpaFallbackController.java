package com.statesync.common;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

@Controller
public class SpaFallbackController {

    @GetMapping({
            "/",
            "/login",
            "/workspaces",
            "/workspaces/{id}",
            "/workspaces/{id}/history",
            "/workspaces/{id}/members"
    })
    public String forwardSpa() {
        return "forward:/index.html";
    }
}
