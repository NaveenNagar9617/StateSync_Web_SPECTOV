package com.statesync;

import org.springframework.boot.SpringApplication;

public class TestStatesyncApplication {

	public static void main(String[] args) {
		SpringApplication.from(StatesyncApplication::main).with(TestcontainersConfiguration.class).run(args);
	}

}
